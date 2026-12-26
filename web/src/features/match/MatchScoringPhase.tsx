import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonStyles'
import { toast } from '@/components/ui/toast'
import { getCharacter } from '@/domain/characters'
import {
  calcChamberDiff,
  formatCost,
  formatSeconds,
  round2,
} from '@/domain/cost'
import type { MatchSide } from '@/domain/ruleset'
import { getWeapon } from '@/domain/weapons'
import { getCharacterName, getWeaponName, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { ChamberDraftInput, ChamberTimeInput, MatchState } from '@/services'
import { computeCostBreakdown } from './lineup'
import {
  countFourStarPicks,
  formatLocalizedMilestoneSummary,
  formatWinReason,
  getSeriesWinsForSide,
} from './series'

interface Props {
  state: MatchState
  mySide: MatchSide | null
  myMemberIndex?: number | null
  isCaptain?: boolean
  isAdmin?: boolean
  onSubmitScores: (side: MatchSide, chambers: ChamberTimeInput[]) => void
  onUpdateChamberDraft?: (side: MatchSide, chambers: ChamberDraftInput[]) => void
  onRequestWeaponUnlock?: () => void
}

const DEFAULT_CHAMBERS: ChamberTimeInput[] = [
  { minutes: 8, seconds: 0 },
  { minutes: 8, seconds: 0 },
  { minutes: 8, seconds: 0 },
]

function toDraftStrings(
  draft: ChamberDraftInput[] | null | undefined,
  submitted: ChamberTimeInput[] | null | undefined,
): ChamberDraftInput[] {
  if (draft && draft.length === 3) {
    return draft.map((c) => ({ minutes: c.minutes ?? '', seconds: c.seconds ?? '' }))
  }
  const src = submitted && submitted.length === 3 ? submitted : DEFAULT_CHAMBERS
  return src.map((c) => ({ minutes: String(c.minutes), seconds: String(c.seconds) }))
}

function parseChamberDraft(entry: ChamberDraftInput): ChamberTimeInput | null {
  const mStr = entry.minutes.trim()
  const sStr = entry.seconds.trim()
  if (!/^\d+$/.test(mStr) || !/^\d+$/.test(sStr)) return null
  const minutes = Number(mStr)
  const seconds = Number(sStr)
  if (!Number.isInteger(minutes) || !Number.isInteger(seconds)) return null
  if (minutes < 0 || minutes > 10 || seconds < 0 || seconds > 59) return null
  if (minutes * 60 + seconds > 600) return null
  return { minutes, seconds }
}

interface SideScoreFormProps {
  side: MatchSide
  state: MatchState
  isMySide: boolean
  myMemberIndex: number | null
  isCaptain: boolean
  isAdmin: boolean
  onSubmitScores: (side: MatchSide, chambers: ChamberTimeInput[]) => void
  onUpdateChamberDraft?: (side: MatchSide, chambers: ChamberDraftInput[]) => void
}

function SideScoreForm({
  side,
  state,
  isMySide,
  myMemberIndex,
  isCaptain,
  isAdmin,
  onSubmitScores,
  onUpdateChamberDraft,
}: SideScoreFormProps) {
  const { t, locale } = useT()
  const is3v3 = state.format === '3v3'
  const sideState = state.sides[side]
  const members = sideState.members ?? []
  const canSubmitTeam = !is3v3 || isAdmin || (isMySide && isCaptain)
  const roomCost = (idx: number): number => {
    if (!is3v3) return 0
    const order =
      sideState.lineup && sideState.lineup.length === sideState.picks.length
        ? sideState.lineup
        : sideState.picks.map((_, i) => i)
    const slice = order.slice(idx * 8, idx * 8 + 8)
    return round2(
      slice.reduce((sum, pickIdx) => sum + (sideState.picks[pickIdx]?.totalSlotCost ?? 0), 0),
    )
  }
  const isBlue = side === 'blue'
  const [rawChambers, setRawChambers] = useState<ChamberDraftInput[]>(() =>
    toDraftStrings(sideState.draftChambers, sideState.chambers),
  )
  const lastSentJsonRef = useRef<string | null>(null)
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const remoteDraftJson = JSON.stringify(sideState.draftChambers ?? null)
  useEffect(() => {
    if (!sideState.draftChambers || sideState.draftChambers.length !== 3) return
    if (remoteDraftJson === lastSentJsonRef.current) return
    setRawChambers(toDraftStrings(sideState.draftChambers, sideState.chambers))
  }, [remoteDraftJson, sideState.draftChambers, sideState.chambers])

  useEffect(() => () => clearTimeout(draftTimerRef.current), [])

  const parsedChambers = rawChambers.map(parseChamberDraft)
  const diffs = parsedChambers.map((p) => (p ? calcChamberDiff(p.minutes, p.seconds) : null))
  const allValid = parsedChambers.every((p, idx) => p !== null && diffs[idx] !== null)
  const totalChamberDiff = diffs.reduce<number>((sum, d) => sum + (d ?? 0), 0)
  const breakdown = computeCostBreakdown(sideState.picks)
  const milestone = formatLocalizedMilestoneSummary(
    sideState.totalCost,
    state.ruleset.costRules,
    locale,
  )
  const refSec = sideState.weaponRefinementSeconds ?? 0
  const addedSeconds = round2(sideState.costPenaltySeconds + refSec)
  const overtime = round2(sideState.overtimePenaltySeconds ?? 0)
  const totalAddedSeconds = round2(addedSeconds + overtime)
  const projectedTotal = round2(totalAddedSeconds + totalChamberDiff)

  const handleTimeChange = (idx: number, field: 'minutes' | 'seconds', raw: string) => {
    const next = rawChambers.map((item, i) => (i === idx ? { ...item, [field]: raw } : item))
    setRawChambers(next)
    if (onUpdateChamberDraft) {
      clearTimeout(draftTimerRef.current)
      draftTimerRef.current = setTimeout(() => {
        lastSentJsonRef.current = JSON.stringify(next)
        onUpdateChamberDraft(side, next)
      }, 120)
    }
  }

  const handleSubmit = () => {
    if (!allValid) {
      toast.error(t('match.scoring.invalidTimeError'))
      return
    }
    const valid = parsedChambers.filter((p): p is ChamberTimeInput => p !== null)
    onSubmitScores(side, valid)
  }

  const sideShort = isBlue ? t('match.board.blueShort') : t('match.board.redShort')

  return (
    <section
      data-score-form={side}
      aria-label={isBlue ? t('match.scoring.formAriaBlue') : t('match.scoring.formAriaRed')}
      className={cn(
        'panel flex flex-col justify-between gap-3 p-4',
        isBlue ? 'border-hydro/45' : 'border-danger/45',
      )}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'rounded px-2 py-0.5 text-[11px] font-extrabold uppercase',
                isBlue ? 'bg-hydro/20 text-hydro' : 'bg-danger/20 text-danger',
              )}
            >
              {isBlue ? t('common.blueTeam') : t('common.redTeam')}
            </span>
            <h2 className="text-base font-bold text-text">
              {sideState.player?.displayName ?? '—'}
            </h2>
            {isMySide && (
              <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-bold text-gold-strong">
                {t('match.scoring.youBadge')}
              </span>
            )}
            {sideState.scoreSubmitted && (
              <span className="rounded bg-success/15 px-1.5 py-0.5 text-[10px] font-bold text-success">
                {t('match.scoring.submittedBadge')}
              </span>
            )}
          </div>
          <span className="font-mono text-xs font-bold text-gold-strong">
            {t('match.scoring.chambersDiffBadge', { diff: totalChamberDiff })}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted">
          {t('match.scoring.chamberFormulaBefore')}{' '}
          <code className="text-text">{t('match.scoring.chamberFormulaCode')}</code>
          {t('match.scoring.chamberFormulaAfter')}
        </p>

        <div className="mt-3 flex flex-col gap-2">
          {rawChambers.map((ch, idx) => {
            const diff = diffs[idx]
            const invalid = diff === null
            const canEditRoom =
              !is3v3 || isAdmin || (isMySide && (isCaptain || myMemberIndex === idx))
            const roomMember = is3v3 ? members[idx] : undefined
            return (
              <div
                key={idx}
                className={cn(
                  'flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-bg/50 px-2.5 py-2 sm:px-3',
                  invalid ? 'border-danger/70' : 'border-line',
                )}
              >
                <div className="min-w-12 sm:min-w-20">
                  <div className="text-xs font-bold text-text">
                    {is3v3
                      ? t('match.teams.roomLabel', { n: idx + 1 })
                      : t('match.scoring.chamberLabel', { n: idx + 1 })}
                  </div>
                  {is3v3 && (
                    <div className="truncate text-[10px] text-muted">
                      {roomMember?.player?.displayName ?? '—'} · {formatCost(roomCost(idx))}c
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="flex items-center gap-1 text-[11px] text-muted">
                    <span>{t('match.scoring.minutes')}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={!canEditRoom}
                      aria-label={t('match.scoring.minutesAria', { n: idx + 1 })}
                      value={ch.minutes}
                      onChange={(e) => handleTimeChange(idx, 'minutes', e.target.value)}
                      className={cn(
                        'h-10 w-14 rounded-lg border bg-panel px-1.5 text-center font-mono text-base text-text focus:border-gold focus:outline-none disabled:opacity-50 sm:text-sm xl:h-8 xl:px-2',
                        invalid ? 'border-danger' : 'border-line',
                      )}
                    />
                  </label>
                  <span className="font-mono text-sm font-bold text-muted">:</span>
                  <label className="flex items-center gap-1 text-[11px] text-muted">
                    <span>{t('match.scoring.seconds')}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={!canEditRoom}
                      aria-label={t('match.scoring.secondsAria', { n: idx + 1 })}
                      value={ch.seconds}
                      onChange={(e) => handleTimeChange(idx, 'seconds', e.target.value)}
                      className={cn(
                        'h-10 w-14 rounded-lg border bg-panel px-1.5 text-center font-mono text-base text-text focus:border-gold focus:outline-none disabled:opacity-50 sm:text-sm xl:h-8 xl:px-2',
                        invalid ? 'border-danger' : 'border-line',
                      )}
                    />
                  </label>
                </div>
                <span
                  className={cn(
                    'min-w-12 text-right font-mono text-xs font-bold sm:min-w-16',
                    invalid ? 'text-[11px] text-danger' : 'text-gold-strong',
                  )}
                >
                  {invalid ? t('match.scoring.formatError') : `+${diff}s`}
                </span>
              </div>
            )
          })}
        </div>

        {/* Thông tin Cost & Thời gian của bên này */}
        <div
          aria-label={t('match.board.sideStatsAria', { side: sideShort })}
          className="mt-3 grid grid-cols-2 gap-2 text-xs"
        >
          <div className="rounded-xl border border-line bg-bg/55 p-2.5">
            <div className="text-[11px] font-medium text-muted">Cost</div>
            <div className="mt-0.5 font-mono text-base font-extrabold text-gold-strong">
              {formatCost(sideState.totalCost)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted">
              {t('match.scoreboard.charShort')} {formatCost(breakdown.characterCost)} ·{' '}
              {t('match.scoreboard.weaponShort')} {formatCost(breakdown.weaponCost)}
            </div>
          </div>

          <div className="rounded-xl border border-line bg-bg/55 p-2.5">
            <div className="text-[11px] font-medium text-muted">
              {t('match.scoring.currentMilestone')}
            </div>
            <div className="mt-0.5 font-mono text-base font-extrabold text-text">
              {milestone.rangeLabel}
            </div>
            <div className="mt-0.5 text-[11px] text-muted">{milestone.rateLabel}</div>
          </div>

          <div className="rounded-xl border border-line bg-bg/55 p-2.5">
            <div className="text-[11px] font-medium text-muted">
              {t('match.board.addedLong')}
            </div>
            <div className="mt-0.5 font-mono text-base font-extrabold text-gold-strong">
              +{formatSeconds(addedSeconds)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted">
              {refSec > 0
                ? t('match.scoring.costRefDetail', {
                    costSec: formatSeconds(sideState.costPenaltySeconds),
                    refSec: formatSeconds(refSec),
                  })
                : t('match.scoring.fromCost')}
            </div>
          </div>

          <div className="rounded-xl border border-line bg-bg/55 p-2.5">
            <div className="text-[11px] font-medium text-muted">
              {t('match.board.overtimeLong')}
            </div>
            <div
              className={cn(
                'mt-0.5 font-mono text-base font-extrabold',
                overtime > 0 ? 'text-danger' : 'text-text',
              )}
            >
              {overtime > 0 ? `+${formatSeconds(overtime)}` : '0s'}
            </div>
            <div className="mt-0.5 text-[11px] text-muted">{t('match.scoring.overtimeSub')}</div>
          </div>

          <div className="col-span-2 flex items-center justify-between gap-2 rounded-xl border border-gold/30 bg-gold/5 px-3 py-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gold-strong">
              {t('match.scoring.totalAddedUpper')}
            </span>
            <span className="font-mono text-base font-black text-gold-strong">
              +{formatSeconds(totalAddedSeconds)}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/30 bg-gold/5 px-3.5 py-2.5">
        <div className="text-xs sm:text-sm">
          <div className="text-muted">
            {t('match.scoring.total3Chambers')}{' '}
            <strong className="text-text">+{totalChamberDiff}s</strong>
          </div>
          <div>
            {t('match.scoring.projectedTotal')}{' '}
            <strong className="text-gold-strong">{formatSeconds(projectedTotal)}</strong>
          </div>
        </div>
        <Button variant="primary" size="sm" disabled={!allValid || !canSubmitTeam} onClick={handleSubmit}>
          {sideState.scoreSubmitted
            ? isBlue
              ? t('match.scoring.updateBlue')
              : t('match.scoring.updateRed')
            : isBlue
              ? t('match.scoring.confirmBlue')
              : t('match.scoring.confirmRed')}
        </Button>
      </div>
    </section>
  )
}

export function MatchScoringPhase({
  state,
  mySide,
  myMemberIndex = null,
  isCaptain = true,
  isAdmin = false,
  onSubmitScores,
  onUpdateChamberDraft,
  onRequestWeaponUnlock,
}: Props) {
  const { t, locale } = useT()
  const is3v3 = state.format === '3v3'
  const canSubmitScores = state.status === 'scoring' && (isAdmin || mySide !== null)
  const canRequestUnlockInScoring = Boolean(
    state.status === 'scoring' &&
      mySide &&
      (!is3v3 || isCaptain) &&
      state.sides[mySide].weaponsLocked &&
      !state.sides.blue.scoreSubmitted &&
      !state.sides.red.scoreSubmitted &&
      onRequestWeaponUnlock,
  )

  const lastGame = state.gameHistory?.[state.gameHistory.length - 1] ?? null
  const isBo3 = state.format === 'bo3'
  const blueSeriesWins = getSeriesWinsForSide(state, 'blue')
  const redSeriesWins = getSeriesWinsForSide(state, 'red')
  const lastWinReasonText = formatWinReason(state.lastGameWinReason, locale)

  const renderScoreCard = (side: MatchSide) => {
    const s = state.sides[side]
    const isBlue = side === 'blue'
    const isWinner =
      state.status === 'between_games'
        ? lastGame?.winnerSide === side
        : state.status === 'finished'
          ? isBo3
            ? lastGame?.winnerSide === side
            : state.winnerSide === side
          : false
    const refSec = s.weaponRefinementSeconds ?? 0
    const overtimeSec = s.overtimePenaltySeconds ?? 0
    const fourStarCount = countFourStarPicks(s.picks)
    const activeWinReason =
      state.status === 'between_games' ? lastGame?.winReason : state.lastGameWinReason
    const isForfeitCard =
      !s.scoreSubmitted &&
      (state.status === 'finished' || state.status === 'between_games') &&
      activeWinReason === 'forfeit_timeout'

    return (
      <section
        className={cn(
          'panel flex flex-col gap-3 p-4',
          isBlue ? 'border-hydro/40' : 'border-danger/40',
          isWinner && 'ring-2 ring-gold',
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line/70 pb-2.5">
          <div>
            <div className="flex items-center gap-2">
              <span className={cn('text-sm font-extrabold', isBlue ? 'text-hydro' : 'text-danger')}>
                {isBlue ? t('match.scoring.blueFull') : t('match.scoring.redFull')}
              </span>
              {isWinner && (
                <span className="rounded bg-gold/25 px-2 py-0.5 text-xs font-extrabold text-gold-strong">
                  {t('match.scoring.victoryBadge')}
                </span>
              )}
            </div>
            <div className="text-base font-bold text-text">{s.player?.displayName ?? '—'}</div>
            {(s.signoraUsedThisGame || s.supachaiUsedThisGame) && (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {s.signoraUsedThisGame && (
                  <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold text-gold-strong">
                    {t('match.teams.signoraActiveBadge')}
                  </span>
                )}
                {s.supachaiUsedThisGame && (
                  <span className="rounded bg-hydro/15 px-1.5 py-0.5 text-[10px] font-bold text-hydro">
                    {t('match.roster.supachaiBadge')}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="text-left sm:text-right">
            <div className="text-[11px] text-muted">
              Cost: {formatCost(s.totalCost)} (+{formatSeconds(s.costPenaltySeconds)})
              {' · '}
              <span>{t('match.scoring.fourStarCount', { count: fourStarCount })}</span>
              {refSec > 0 && (
                <>
                  {' · '}
                  <span className="font-semibold text-pyro">
                    {t('match.scoring.refLabel', { time: formatSeconds(refSec) })}
                  </span>
                </>
              )}
              {overtimeSec > 0 && (
                <>
                  {' · '}
                  <span className="font-semibold text-danger">
                    {t('match.scoring.overtimeLabel', { time: formatSeconds(overtimeSec) })}
                  </span>
                </>
              )}
            </div>
            {s.scoreSubmitted && s.finalScore !== null ? (
              <div className="text-xl font-extrabold text-gold-strong">
                {t('match.scoring.totalScore', { score: formatSeconds(s.finalScore) })}
              </div>
            ) : isForfeitCard ? (
              <div className={cn('text-sm font-extrabold', isWinner ? 'text-success' : 'text-danger')}>
                {isWinner ? t('match.scoring.winByTimeout') : t('match.scoring.lossByTimeout')}
              </div>
            ) : (
              <div className="text-xs text-muted">{t('match.scoring.notSubmitted')}</div>
            )}
          </div>
        </div>

        {s.scoreSubmitted && s.chambers && s.chamberDiffs ? (
          <div className="rounded-lg border border-line bg-bg/60 p-3 text-xs">
            <div className="mb-1.5 font-semibold text-muted">
              {t('match.scoring.chambersBreakdownTitle')}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {s.chambers.map((ch, idx) => (
                <div key={idx} className="rounded bg-panel-2 p-2">
                  <div className="text-[11px] text-muted">
                    {t('match.scoring.stageLabel', { n: idx + 1 })}
                  </div>
                  <div className="font-mono text-text">
                    {String(ch.minutes).padStart(2, '0')}:{String(ch.seconds).padStart(2, '0')}
                  </div>
                  <div className="font-bold text-gold-strong">+{s.chamberDiffs?.[idx]}s</div>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-line/60 pt-2 font-semibold">
              <span>
                {t('match.scoring.formulaCost', { time: formatSeconds(s.costPenaltySeconds) })}
                {refSec > 0 ? t('match.scoring.formulaRef', { time: formatSeconds(refSec) }) : ''}
                {overtimeSec > 0
                  ? t('match.scoring.formulaOvertime', { time: formatSeconds(overtimeSec) })
                  : ''}
                {t('match.scoring.formulaChambers', { seconds: s.chamberTotalSeconds ?? 0 })}
              </span>
              <span className="text-sm text-gold-strong">= {formatSeconds(s.finalScore ?? 0)}</span>
            </div>
          </div>
        ) : isForfeitCard ? (
          <p className={cn('py-4 text-center text-xs font-semibold', isWinner ? 'text-success' : 'text-danger')}>
            {isWinner ? t('match.scoring.forfeitWinDesc') : t('match.scoring.forfeitLossDesc')}
          </p>
        ) : (
          <p className="py-4 text-center text-xs text-muted">{t('match.scoring.waitingScores')}</p>
        )}

        {s.picks.some((p) => p.characterCustomCostNote || p.weaponCustomCostNote) && (
          <div className="rounded-lg border border-hydro/35 bg-hydro/5 px-3 py-2 text-[11px]">
            <div className="mb-1 font-bold text-hydro">{t('match.teams.customCostApplied')}</div>
            <ul className="space-y-0.5 text-text">
              {s.picks.flatMap((p) => {
                const items: string[] = []
                const ch = getCharacter(p.characterSlug)
                const chName = ch ? getCharacterName(ch, locale) : p.characterSlug
                if (p.characterCustomCostNote) {
                  items.push(
                    `• ${chName} (C${p.constellation} · ${formatCost(p.characterCost)} cost): ${p.characterCustomCostNote}`,
                  )
                }
                if (p.weaponCustomCostNote && p.weaponSlug) {
                  const wp = getWeapon(p.weaponSlug)
                  const wpName = wp ? getWeaponName(wp, locale) : p.weaponSlug
                  items.push(
                    `• ${wpName} (R${p.refinement} · ${formatCost(p.weaponCost)} cost · ${chName} C${p.constellation}): ${p.weaponCustomCostNote}`,
                  )
                }
                return items.map((line, i) => <li key={`${p.slot}-${i}`}>{line}</li>)
              })}
            </ul>
          </div>
        )}
      </section>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {state.status === 'finished' && (
        <section className="panel border-gold/50 bg-gradient-to-r from-gold/15 via-panel to-gold/15 p-5 text-center">
          <div className="text-xs font-bold uppercase tracking-widest text-gold">
            {isBo3
              ? t('match.scoring.finalResultBo3')
              : is3v3
                ? `${t('match.scoring.finalResult')} · ${t('match.format3v3Badge')}`
                : t('match.scoring.finalResult')}
          </div>
          <h2 className="mt-1 text-2xl font-extrabold text-gold-strong sm:text-3xl">
            {state.winnerSide === 'blue'
              ? t('match.scoring.blueWonHeadline', {
                  name: state.sides.blue.player?.displayName ?? t('match.board.blueShort'),
                })
              : state.winnerSide === 'red'
                ? t('match.scoring.redWonHeadline', {
                    name: state.sides.red.player?.displayName ?? t('match.board.redShort'),
                  })
                : isBo3
                  ? t('match.scoring.bo3DrawHeadline')
                  : t('match.scoring.bo1DrawHeadline')}
          </h2>
          {isBo3 ? (
            <div className="mt-2 flex flex-col items-center gap-1">
              <div className="font-mono text-xl font-black">
                <span className="text-hydro">{blueSeriesWins}</span>
                <span className="mx-2 text-muted">-</span>
                <span className="text-danger">{redSeriesWins}</span>
              </div>
              {lastWinReasonText && (
                <p className="text-xs font-semibold text-gold-strong">
                  {t('match.scoring.lastGameReason', { reason: lastWinReasonText })}
                </p>
              )}
            </div>
          ) : state.lastGameWinReason === 'forfeit_timeout' ? (
            lastWinReasonText && (
              <p className="mt-2 text-sm font-semibold text-gold-strong">{lastWinReasonText}</p>
            )
          ) : (
            <>
              <p className="mt-2 text-sm text-muted">
                {t('match.board.blueShort')}:{' '}
                <strong className="text-hydro">
                  {formatSeconds(state.sides.blue.finalScore ?? 0)}
                </strong>{' '}
                · {t('match.board.redShort')}:{' '}
                <strong className="text-danger">
                  {formatSeconds(state.sides.red.finalScore ?? 0)}
                </strong>{' '}
                {t('match.scoring.bo1SummaryNote')}
              </p>
              {lastWinReasonText && (
                <p className="mt-1 text-xs font-semibold text-gold-strong">{lastWinReasonText}</p>
              )}
            </>
          )}
          <div className="mt-4">
            <Link to="/lobby" className={buttonClass('primary', 'md')}>
              {t('match.scoring.createNewMatch')}
            </Link>
          </div>
        </section>
      )}

      {state.status === 'finished' && isBo3 && (state.gameHistory?.length ?? 0) > 0 && (
        <section className="panel border-line/80 p-4">
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-gold-strong">
            {t('match.scoring.bo3SummaryTitle')}
          </h3>
          <div className="grid gap-3 md:grid-cols-3">
            {state.gameHistory?.map((g) => {
              const reasonText = formatWinReason(g.winReason, locale)
              return (
                <div
                  key={g.gameNumber}
                  className="rounded-xl border border-line bg-bg/55 p-3 text-xs"
                >
                  <div className="mb-2 flex items-center justify-between border-b border-line/60 pb-1.5">
                    <span className="font-extrabold text-gold-strong">
                      {t('match.prevPicks.gameTitle', { game: g.gameNumber })}
                    </span>
                    <span
                      className={cn(
                        'rounded px-2 py-0.5 text-[10px] font-bold',
                        g.winnerSide === 'blue'
                          ? 'bg-hydro/20 text-hydro'
                          : g.winnerSide === 'red'
                            ? 'bg-danger/20 text-danger'
                            : 'bg-panel-2 text-muted',
                      )}
                    >
                      {g.winnerSide === 'blue'
                        ? t('match.scoring.gameWinner', {
                            name: g.blue.player?.displayName ?? t('match.board.blueShort'),
                          })
                        : g.winnerSide === 'red'
                          ? t('match.scoring.gameWinner', {
                              name: g.red.player?.displayName ?? t('match.board.redShort'),
                            })
                          : t('lobby.draw')}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="text-hydro">
                        {g.blue.player?.displayName ?? t('match.board.blueShort')}
                      </span>
                      <span className="font-mono font-bold text-text">
                        {g.winReason === 'forfeit_timeout' && g.blue.finalScore === null
                          ? g.winnerSide === 'blue'
                            ? t('match.scoring.forfeitWinShort')
                            : t('match.scoring.forfeitLossShort')
                          : `${formatSeconds(g.blue.finalScore ?? 0)} (Cost ${formatCost(g.blue.totalCost)} · ${g.blue.fourStarCount}★4)`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-danger">
                        {g.red.player?.displayName ?? t('match.board.redShort')}
                      </span>
                      <span className="font-mono font-bold text-text">
                        {g.winReason === 'forfeit_timeout' && g.red.finalScore === null
                          ? g.winnerSide === 'red'
                            ? t('match.scoring.forfeitWinShort')
                            : t('match.scoring.forfeitLossShort')
                          : `${formatSeconds(g.red.finalScore ?? 0)} (Cost ${formatCost(g.red.totalCost)} · ${g.red.fourStarCount}★4)`}
                      </span>
                    </div>
                  </div>
                  {reasonText && (
                    <div className="mt-1.5 text-[11px] font-medium text-gold">{reasonText}</div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {canSubmitScores && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-bg/60 px-3.5 py-2 text-xs text-muted">
            <span>{t('match.scoring.canSubmitHint')}</span>
            {canRequestUnlockInScoring && (
              <Button
                size="sm"
                variant="secondary"
                disabled={Boolean(state.weaponUnlockRequest)}
                onClick={onRequestWeaponUnlock}
              >
                {state.weaponUnlockRequest?.requesterSide === mySide
                  ? t('match.teams.waitingWeaponUnlock')
                  : t('match.teams.requestWeaponUnlock')}
              </Button>
            )}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {(['blue', 'red'] as const).map((side) => (
              <SideScoreForm
                key={`${side}-${state.currentGame ?? 1}-${JSON.stringify(state.sides[side].chambers)}`}
                side={side}
                state={state}
                isMySide={mySide === side}
                myMemberIndex={myMemberIndex}
                isCaptain={isCaptain}
                isAdmin={isAdmin}
                onSubmitScores={onSubmitScores}
                onUpdateChamberDraft={onUpdateChamberDraft}
              />
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 lg:gap-4">
        {renderScoreCard('blue')}
        {renderScoreCard('red')}
      </div>
    </div>
  )
}
