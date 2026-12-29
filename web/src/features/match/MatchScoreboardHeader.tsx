import { Link } from 'react-router'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { computeCostBreakdown } from './lineup'
import { getSeriesWinsForSide } from './series'
import { formatCost, formatSeconds, round2 } from '@/domain/cost'
import { getStepBaseSeconds, type MatchSide } from '@/domain/ruleset'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { MatchState } from '@/services'

interface Props {
  state: MatchState
  countdown: number | null
}

function formatClock(seconds: number | null): string {
  if (seconds === null) return '--:--'
  const isNegative = seconds < 0
  const abs = Math.abs(Math.trunc(seconds))
  const m = Math.floor(abs / 60)
  const s = abs % 60
  return `${isNegative ? '-' : ''}${m}:${String(s).padStart(2, '0')}`
}

export function MatchScoreboardHeader({ state, countdown }: Props) {
  const { t } = useT()
  const phaseTitle = (() => {
    switch (state.status) {
      case 'lobby':
        return t('match.phaseTitle.lobby')
      case 'drafting':
        return t('match.phaseTitle.drafting')
      case 'weapon_phase':
        return t('match.phaseTitle.weapon_phase')
      case 'scoring':
        return t('match.phaseTitle.scoring')
      case 'between_games':
        return t('match.phaseTitle.between_games')
      case 'finished':
        return t('match.phaseTitle.finished')
      default:
        return state.status
    }
  })()
  const activeStep =
    state.status === 'drafting' ? state.ruleset.draftSteps[state.currentStepIndex] ?? null : null
  const blueCosts = computeCostBreakdown(state.sides.blue.picks)
  const redCosts = computeCostBreakdown(state.sides.red.picks)
  const blueRefSec = state.sides.blue.weaponRefinementSeconds ?? blueCosts.weaponRefinementSeconds
  const redRefSec = state.sides.red.weaponRefinementSeconds ?? redCosts.weaponRefinementSeconds

  const blueReadyDone =
    (state.status === 'weapon_phase' && state.sides.blue.weaponsLocked) ||
    ((state.status === 'scoring' || state.status === 'finished') && state.sides.blue.scoreSubmitted)
  const redReadyDone =
    (state.status === 'weapon_phase' && state.sides.red.weaponsLocked) ||
    ((state.status === 'scoring' || state.status === 'finished') && state.sides.red.scoreSubmitted)

  const blueActive = activeStep?.side === 'blue' || (state.status === 'weapon_phase' && !state.sides.blue.weaponsLocked)
  const redActive = activeStep?.side === 'red' || (state.status === 'weapon_phase' && !state.sides.red.weaponsLocked)

  const renderStatusIcon = (side: MatchSide, done: boolean, active: boolean) => {
    const isBlue = side === 'blue'
    if (done) {
      return (
        <span
          title={t('match.scoreboard.doneTitle')}
          className="flex size-9 shrink-0 items-center justify-center rounded-full border border-success/60 bg-success/15 text-success"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M5 13l4 4L19 7" />
          </svg>
        </span>
      )
    }
    return (
      <span
        title={active ? t('match.scoreboard.activeTitle') : t('match.scoreboard.waitingTitle')}
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-full border transition',
          active
            ? isBlue
              ? 'border-hydro bg-hydro/15 text-hydro animate-pulse'
              : 'border-danger bg-danger/15 text-danger animate-pulse'
            : 'border-gold/40 bg-gold/10 text-gold',
        )}
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 2.5M9 3h6" />
        </svg>
      </span>
    )
  }

  const useReserveTime = Boolean(state.ruleset.useReserveTime)
  const reserveDefault = state.ruleset.reserveTimeSeconds ?? 120
  const blueSavedReserve = state.sides.blue.reserveRemainingSeconds ?? reserveDefault
  const redSavedReserve = state.sides.red.reserveRemainingSeconds ?? reserveDefault

  const maxOvertimeSeconds = state.ruleset.maxOvertimeSeconds ?? 600
  const blueSavedOvertime = state.sides.blue.overtimePenaltySeconds ?? 0
  const redSavedOvertime = state.sides.red.overtimePenaltySeconds ?? 0

  const effectiveCountdown =
    state.paused && typeof state.pausedRemainingSeconds === 'number'
      ? Math.ceil(state.pausedRemainingSeconds)
      : countdown

  const calcLiveTiming = (side: MatchSide, savedReserve: number, savedOvertime: number) => {
    if (effectiveCountdown === null || effectiveCountdown >= 0) {
      return {
        turnDisplay: effectiveCountdown,
        liveReserve: savedReserve,
        liveOvertime: 0,
        consumingReserve: false,
      }
    }
    const elapsedOver = -effectiveCountdown
    const capOvertime = (rawOver: number) =>
      maxOvertimeSeconds > 0
        ? Math.min(rawOver, Math.max(0, maxOvertimeSeconds - savedOvertime))
        : rawOver
    if (state.status === 'drafting' && activeStep?.side === side) {
      if (useReserveTime) {
        const liveReserve = Math.max(0, savedReserve - elapsedOver)
        const liveOvertime = capOvertime(Math.max(0, elapsedOver - savedReserve))
        return {
          turnDisplay: liveReserve > 0 ? 0 : -liveOvertime,
          liveReserve,
          liveOvertime,
          consumingReserve: liveReserve > 0,
        }
      }
      const liveOvertime = capOvertime(elapsedOver)
      return {
        turnDisplay: -liveOvertime,
        liveReserve: savedReserve,
        liveOvertime,
        consumingReserve: false,
      }
    }
    if (state.status === 'weapon_phase') {
      return {
        turnDisplay: Math.max(0, effectiveCountdown),
        liveReserve: savedReserve,
        liveOvertime: 0,
        consumingReserve: false,
      }
    }
    return {
      turnDisplay: effectiveCountdown,
      liveReserve: savedReserve,
      liveOvertime: 0,
      consumingReserve: false,
    }
  }

  const blueTiming = calcLiveTiming('blue', blueSavedReserve, blueSavedOvertime)
  const redTiming = calcLiveTiming('red', redSavedReserve, redSavedOvertime)

  const blueTotalOvertime = blueSavedOvertime + blueTiming.liveOvertime
  const redTotalOvertime = redSavedOvertime + redTiming.liveOvertime
  const isBo3 = state.format === 'bo3'
  const is3v3 = state.format === '3v3'
  const winsToWin = state.winsToWin ?? 2
  const blueSeriesWins = getSeriesWinsForSide(state, 'blue')
  const redSeriesWins = getSeriesWinsForSide(state, 'red')

  const render3v3MembersStrip = (side: MatchSide, alignEnd = false) => {
    if (!is3v3) return null
    const members = state.sides[side].members ?? []
    if (members.length === 0) return null
    return (
      <div className={cn('mt-1 flex flex-wrap items-center gap-1', alignEnd && 'justify-end')}>
        {members.map((m) => {
          const online = m.online !== false
          return (
            <span
              key={`${side}-m-${m.slotIndex}`}
              className={cn(
                'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium',
                m.slotIndex === 0
                  ? 'border-gold/45 bg-gold/10 text-gold-strong'
                  : 'border-line bg-bg/60 text-muted',
              )}
            >
              <span className={cn('size-1.5 rounded-full', online ? 'bg-success' : 'bg-danger')} />
              <span>P{m.slotIndex + 1}</span>
              <span className="max-w-20 truncate text-text">{m.player?.displayName ?? '—'}</span>
            </span>
          )
        })}
      </div>
    )
  }

  const getWaitingSideTurnSeconds = (side: MatchSide): number => {
    const nextSideStep = state.ruleset.draftSteps
      .slice(state.currentStepIndex)
      .find((s) => s.side === side)
    if (nextSideStep) return getStepBaseSeconds(state.ruleset, nextSideStep)
    return state.ruleset.pickSeconds ?? state.ruleset.perTurnSeconds
  }

  const blueWaitingSec = getWaitingSideTurnSeconds('blue')
  const redWaitingSec = getWaitingSideTurnSeconds('red')

  const blueClock =
    state.status === 'drafting'
      ? activeStep?.side === 'blue'
        ? formatClock(blueTiming.turnDisplay)
        : blueWaitingSec > 0
          ? formatClock(blueWaitingSec)
          : '--:--'
      : state.status === 'weapon_phase'
        ? state.sides.blue.weaponsLocked
          ? t('match.scoreboard.locked')
          : formatClock(blueTiming.turnDisplay)
        : state.sides.blue.finalScore !== null
          ? formatSeconds(state.sides.blue.finalScore)
          : state.status === 'finished' && state.lastGameWinReason === 'forfeit_timeout'
            ? state.winnerSide === 'blue'
              ? t('match.scoreboard.win')
              : t('match.scoreboard.forfeitLoss')
            : '—'

  const redClock =
    state.status === 'drafting'
      ? activeStep?.side === 'red'
        ? formatClock(redTiming.turnDisplay)
        : redWaitingSec > 0
          ? formatClock(redWaitingSec)
          : '--:--'
      : state.status === 'weapon_phase'
        ? state.sides.red.weaponsLocked
          ? t('match.scoreboard.locked')
          : formatClock(redTiming.turnDisplay)
        : state.sides.red.finalScore !== null
          ? formatSeconds(state.sides.red.finalScore)
          : state.status === 'finished' && state.lastGameWinReason === 'forfeit_timeout'
            ? state.winnerSide === 'red'
              ? t('match.scoreboard.win')
              : t('match.scoreboard.forfeitLoss')
            : '—'

  const clockColorClass = (
    side: MatchSide,
    timing: ReturnType<typeof calcLiveTiming>,
    weaponsLocked: boolean,
  ) =>
    timing.liveOvertime > 0
      ? 'text-danger animate-pulse'
      : timing.consumingReserve
        ? 'text-gold-strong'
        : state.status === 'weapon_phase' && weaponsLocked
          ? 'text-xs font-bold text-success sm:text-sm'
          : activeStep?.side === side
            ? side === 'blue'
              ? 'text-hydro'
              : 'text-danger'
            : 'text-text'

  const blueTotalAdded = round2(
    state.sides.blue.costPenaltySeconds + blueRefSec + blueTotalOvertime,
  )
  const redTotalAdded = round2(
    state.sides.red.costPenaltySeconds + redRefSec + redTotalOvertime,
  )

  const renderPresenceBadge = (side: MatchSide) => {
    const sideState = state.sides[side]
    if (!sideState.player) return null
    const online = sideState.online !== false
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold',
          online
            ? 'border-success/40 bg-success/10 text-success'
            : 'border-danger/60 bg-danger/15 text-danger animate-pulse',
        )}
      >
        <span className={cn('size-1.5 rounded-full', online ? 'bg-success' : 'bg-danger')} />
        {online ? t('match.presence.online') : t('match.presence.offline')}
      </span>
    )
  }

  return (
    <section
      aria-label={t('match.scoreboard.aria')}
      className={cn(
        'panel px-3 py-2.5 sm:px-4 lg:px-5 lg:py-3',
        state.status === 'drafting' &&
          'sticky top-0 z-30 border-gold/30 bg-panel/95 shadow-lg backdrop-blur-md',
      )}
    >
      {/* Mobile (< md): clean 2-row 1v1 scoreboard, no duplicate micro-labels */}
      <div className="md:hidden">
        <div className="grid grid-cols-2 gap-3 border-b border-line/40 pb-2">
          {/* Blue player & single cost summary */}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {state.sides.blue.player && (
                <UserAvatar
                  avatarUrl={state.sides.blue.player.avatarUrl}
                  displayName={state.sides.blue.player.displayName}
                  size="xs"
                  className="shrink-0 ring-1 ring-hydro/50"
                />
              )}
              <h2 className="truncate text-sm font-bold text-text">
                {state.sides.blue.player?.displayName ?? t('match.scoreboard.empty')}
              </h2>
              {renderPresenceBadge('blue')}
              {isBo3 && (
                <div className="flex shrink-0 items-center gap-0.5">
                  {Array.from({ length: winsToWin }, (_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'size-2 rounded-full border',
                        idx < blueSeriesWins
                          ? 'border-hydro bg-hydro'
                          : 'border-hydro/40 bg-transparent',
                      )}
                    />
                  ))}
                </div>
              )}
            </div>
            <div className="mt-0.5 text-xs text-muted">
              {formatCost(state.sides.blue.totalCost)} cost ·{' '}
              <strong className="font-mono text-gold-strong">
                +{formatSeconds(blueTotalAdded)}
              </strong>
            </div>
          </div>

          {/* Red player & single cost summary */}
          <div className="min-w-0 text-right">
            <div className="flex items-center justify-end gap-1.5">
              {isBo3 && (
                <div className="flex shrink-0 items-center gap-0.5">
                  {Array.from({ length: winsToWin }, (_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'size-2 rounded-full border',
                        idx < redSeriesWins
                          ? 'border-danger bg-danger'
                          : 'border-danger/40 bg-transparent',
                      )}
                    />
                  ))}
                </div>
              )}
              {renderPresenceBadge('red')}
              <h2 className="truncate text-sm font-bold text-text">
                {state.sides.red.player?.displayName ?? t('match.scoreboard.empty')}
              </h2>
              {state.sides.red.player && (
                <UserAvatar
                  avatarUrl={state.sides.red.player.avatarUrl}
                  displayName={state.sides.red.player.displayName}
                  size="xs"
                  className="shrink-0 ring-1 ring-danger/50"
                />
              )}
            </div>
            <div className="mt-0.5 text-xs text-muted">
              {formatCost(state.sides.red.totalCost)} cost ·{' '}
              <strong className="font-mono text-gold-strong">
                +{formatSeconds(redTotalAdded)}
              </strong>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 pt-2">
          <div className="flex items-baseline gap-1.5">
            <span
              className={cn(
                'font-mono text-xl font-extrabold leading-none tabular-nums',
                clockColorClass('blue', blueTiming, state.sides.blue.weaponsLocked),
              )}
            >
              {blueClock}
            </span>
            {useReserveTime &&
              (state.status === 'drafting' || state.status === 'weapon_phase') && (
                <span
                  className={cn(
                    'font-mono text-xs tabular-nums',
                    blueTiming.consumingReserve
                      ? 'font-bold text-gold-strong'
                      : blueTiming.liveReserve <= 0
                        ? 'font-bold text-danger'
                        : 'text-muted',
                  )}
                >
                  {t('match.scoreboard.reserveShort', { time: formatClock(blueTiming.liveReserve) })}
                </span>
              )}
          </div>

          <div className="px-1 text-center">
            {isBo3 && (
              <div className="text-[11px] font-bold tracking-wider text-gold uppercase">
                {t('match.scoreboard.bo3Short', {
                  current: state.currentGame ?? 1,
                  max: state.maxGames ?? 3,
                })}
              </div>
            )}
            {is3v3 && (
              <div className="text-[10px] font-black tracking-wider text-amber-300 uppercase">
                {t('match.format3v3Badge')}
              </div>
            )}
            <div className="text-xs font-extrabold tracking-wider text-gold-strong sm:text-sm">
              {phaseTitle}
            </div>
            {state.status === 'drafting' && activeStep && (
              <div className="text-xs text-muted">
                {t('match.scoreboard.step', {
                  current: state.currentStepIndex + 1,
                  total: state.ruleset.draftSteps.length,
                })}
              </div>
            )}
          </div>

          <div className="flex items-baseline justify-end gap-1.5 text-right">
            {useReserveTime &&
              (state.status === 'drafting' || state.status === 'weapon_phase') && (
                <span
                  className={cn(
                    'font-mono text-xs tabular-nums',
                    redTiming.consumingReserve
                      ? 'font-bold text-gold-strong'
                      : redTiming.liveReserve <= 0
                        ? 'font-bold text-danger'
                        : 'text-muted',
                  )}
                >
                  {t('match.scoreboard.reserveShort', { time: formatClock(redTiming.liveReserve) })}
                </span>
              )}
            <span
              className={cn(
                'font-mono text-xl font-extrabold leading-none tabular-nums',
                clockColorClass('red', redTiming, state.sides.red.weaponsLocked),
              )}
            >
              {redClock}
            </span>
          </div>
        </div>
      </div>

      {/* iPad (md..lg): clean 3-column header */}
      <div className="hidden items-center gap-2 md:grid md:grid-cols-[1fr_auto_1fr] xl:hidden">
        {/* Bên Trái - Blue */}
        <div className="flex min-w-0 items-center justify-end gap-2 lg:gap-3">
          <div className="hidden lg:block">{renderStatusIcon('blue', blueReadyDone, blueActive)}</div>
          <div className="min-w-0 text-right">
            <div className="flex items-center justify-end gap-1.5 lg:gap-2">
              {isBo3 && (
                <div
                  className="flex items-center gap-1"
                  title={t('match.scoreboard.bo3WinsTitle', { wins: blueSeriesWins })}
                >
                  {Array.from({ length: winsToWin }, (_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'size-2.5 rounded-full border',
                        idx < blueSeriesWins
                          ? 'border-hydro bg-hydro shadow-[0_0_8px_rgba(76,194,241,0.6)]'
                          : 'border-hydro/40 bg-transparent',
                      )}
                    />
                  ))}
                  <span className="ml-0.5 font-mono text-xs font-extrabold text-hydro">
                    {blueSeriesWins}
                  </span>
                </div>
              )}
              <span className="rounded bg-hydro/15 px-1.5 py-0.5 text-[11px] font-bold uppercase text-hydro">
                Blue
              </span>
              {renderPresenceBadge('blue')}
              {state.sides.blue.player && (
                <UserAvatar
                  avatarUrl={state.sides.blue.player.avatarUrl}
                  displayName={state.sides.blue.player.displayName}
                  size="xs"
                  className="shrink-0 ring-1 ring-hydro/50"
                />
              )}
              <h2 className="truncate text-sm font-extrabold uppercase tracking-wide text-text lg:text-base">
                {state.sides.blue.player?.displayName ?? t('match.scoreboard.empty')}
              </h2>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5 text-xs text-muted">
              <span>
                {t('match.scoreboard.charShort')}{' '}
                <strong className="text-text">{formatCost(blueCosts.characterCost)}</strong> ·{' '}
                {t('match.scoreboard.weaponShort')}{' '}
                <strong className="text-text">{formatCost(blueCosts.weaponCost)}</strong>
              </span>
              <span>·</span>
              <span className="font-semibold text-gold-strong">
                +{formatSeconds(state.sides.blue.costPenaltySeconds)}
              </span>
              {blueRefSec > 0 && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-pyro">
                    {t('match.scoreboard.refShort', { time: formatSeconds(blueRefSec) })}
                  </span>
                </>
              )}
              {blueTotalOvertime > 0 && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-danger">
                    {t('match.scoreboard.overtimeShort', {
                      time: formatSeconds(blueTotalOvertime),
                    })}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Trung tâm - Timer & Tên pha */}
        <div className="flex items-center justify-center gap-2 px-1 lg:gap-4 lg:px-4">
          <div className="min-w-14 text-center lg:min-w-20">
            <div
              className={cn(
                'font-mono text-xl font-extrabold tabular-nums lg:text-2xl',
                clockColorClass('blue', blueTiming, state.sides.blue.weaponsLocked),
              )}
            >
              {blueClock}
            </div>
            {useReserveTime && (state.status === 'drafting' || state.status === 'weapon_phase') && (
              <div
                className={cn(
                  'mt-0.5 font-mono text-[11px] font-bold tabular-nums',
                  blueTiming.consumingReserve
                    ? 'text-gold-strong animate-pulse'
                    : blueTiming.liveReserve <= 0
                      ? 'text-danger'
                      : 'text-muted',
                )}
                title={t('match.scoreboard.reserveTitle')}
              >
                {t('match.scoreboard.reserveShort', { time: formatClock(blueTiming.liveReserve) })}
              </div>
            )}
            <div className="text-xs font-semibold text-muted">
              Cost {formatCost(state.sides.blue.totalCost)}
            </div>
          </div>

          <div className="text-center">
            {isBo3 && (
              <div className="mb-0.5 text-[11px] font-extrabold tracking-widest text-gold uppercase">
                {t('match.scoreboard.bo3Upper', {
                  current: state.currentGame ?? 1,
                  max: state.maxGames ?? 3,
                })}
              </div>
            )}
            {is3v3 && (
              <div className="mb-0.5 text-[10px] font-black tracking-widest text-amber-300 uppercase">
                {t('match.format3v3Badge')}
              </div>
            )}
            <div className="text-base font-black tracking-wider text-gold-strong lg:text-xl">
              {phaseTitle}
            </div>
            {state.status === 'drafting' && activeStep && (
              <div className="text-xs font-semibold text-muted">
                {t('match.scoreboard.step', {
                  current: state.currentStepIndex + 1,
                  total: state.ruleset.draftSteps.length,
                })}
              </div>
            )}
          </div>

          <div className="min-w-14 text-center lg:min-w-20">
            <div
              className={cn(
                'font-mono text-xl font-extrabold tabular-nums lg:text-2xl',
                clockColorClass('red', redTiming, state.sides.red.weaponsLocked),
              )}
            >
              {redClock}
            </div>
            {useReserveTime && (state.status === 'drafting' || state.status === 'weapon_phase') && (
              <div
                className={cn(
                  'mt-0.5 font-mono text-[11px] font-bold tabular-nums',
                  redTiming.consumingReserve
                    ? 'text-gold-strong animate-pulse'
                    : redTiming.liveReserve <= 0
                      ? 'text-danger'
                      : 'text-muted',
                )}
                title={t('match.scoreboard.reserveTitle')}
              >
                {t('match.scoreboard.reserveShort', { time: formatClock(redTiming.liveReserve) })}
              </div>
            )}
            <div className="text-xs font-semibold text-muted">
              Cost {formatCost(state.sides.red.totalCost)}
            </div>
          </div>
        </div>

        {/* Bên Phải - Red */}
        <div className="flex min-w-0 items-center justify-start gap-2.5 lg:gap-3">
          <div className="min-w-0 text-left">
            <div className="flex items-center gap-1.5 lg:gap-2">
              <h2 className="truncate text-sm font-extrabold uppercase tracking-wide text-text lg:text-base">
                {state.sides.red.player?.displayName ?? t('match.scoreboard.empty')}
              </h2>
              {state.sides.red.player && (
                <UserAvatar
                  avatarUrl={state.sides.red.player.avatarUrl}
                  displayName={state.sides.red.player.displayName}
                  size="xs"
                  className="shrink-0 ring-1 ring-danger/50"
                />
              )}
              {renderPresenceBadge('red')}
              <span className="rounded bg-danger/15 px-1.5 py-0.5 text-[11px] font-bold uppercase text-danger">
                Red
              </span>
              {isBo3 && (
                <div
                  className="flex items-center gap-1"
                  title={t('match.scoreboard.bo3WinsTitle', { wins: redSeriesWins })}
                >
                  <span className="mr-0.5 font-mono text-xs font-extrabold text-danger">
                    {redSeriesWins}
                  </span>
                  {Array.from({ length: winsToWin }, (_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'size-2.5 rounded-full border',
                        idx < redSeriesWins
                          ? 'border-danger bg-danger shadow-[0_0_8px_rgba(239,107,107,0.6)]'
                          : 'border-danger/40 bg-transparent',
                      )}
                    />
                  ))}
                </div>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
              <span>
                {t('match.scoreboard.charShort')}{' '}
                <strong className="text-text">{formatCost(redCosts.characterCost)}</strong> ·{' '}
                {t('match.scoreboard.weaponShort')}{' '}
                <strong className="text-text">{formatCost(redCosts.weaponCost)}</strong>
              </span>
              <span>·</span>
              <span className="font-semibold text-gold-strong">
                +{formatSeconds(state.sides.red.costPenaltySeconds)}
              </span>
              {redRefSec > 0 && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-pyro">
                    {t('match.scoreboard.refShort', { time: formatSeconds(redRefSec) })}
                  </span>
                </>
              )}
              {redTotalOvertime > 0 && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-danger">
                    {t('match.scoreboard.overtimeShort', {
                      time: formatSeconds(redTotalOvertime),
                    })}
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="hidden lg:block">{renderStatusIcon('red', redReadyDone, redActive)}</div>
        </div>
      </div>

      {/* Desktop (>= xl): exact original HEAD 3-column scoreboard */}
      <div className="hidden items-center gap-3 xl:grid xl:grid-cols-[1fr_auto_1fr]">
        {/* Bên Trái - Blue */}
        <div className="flex items-center justify-end gap-3">
          <div>{renderStatusIcon('blue', blueReadyDone, blueActive)}</div>
          <div className="min-w-0 text-right">
            <div className="flex items-center justify-end gap-2">
              {renderPresenceBadge('blue')}
              {isBo3 && (
                <div
                  className="flex items-center gap-1"
                  title={t('match.scoreboard.bo3WinsTitle', { wins: blueSeriesWins })}
                >
                  {Array.from({ length: winsToWin }, (_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'size-2.5 rounded-full border',
                        idx < blueSeriesWins
                          ? 'border-hydro bg-hydro shadow-[0_0_8px_rgba(76,194,241,0.6)]'
                          : 'border-hydro/40 bg-transparent',
                      )}
                    />
                  ))}
                  <span className="ml-0.5 font-mono text-xs font-extrabold text-hydro">
                    {blueSeriesWins}
                  </span>
                </div>
              )}
              <span className="rounded bg-hydro/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-hydro">
                Blue
              </span>
              {state.sides.blue.player ? (
                <Link
                  to={`/players/${state.sides.blue.player.uid}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-w-0 items-center gap-2 hover:text-gold-strong"
                >
                  <UserAvatar
                    displayName={state.sides.blue.player.displayName}
                    avatarUrl={state.sides.blue.player.avatarUrl}
                    size="xs"
                  />
                  <h2 className="truncate text-lg font-extrabold uppercase tracking-wide text-text hover:text-gold-strong">
                    {state.sides.blue.player.displayName}
                  </h2>
                </Link>
              ) : (
                <h2 className="truncate text-lg font-extrabold uppercase tracking-wide text-text">
                  {t('match.scoreboard.empty')}
                </h2>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center justify-end gap-x-2.5 gap-y-0.5 text-xs text-muted">
              <span>
                {t('match.scoreboard.charCostLabel')}{' '}
                <strong className="text-text">{formatCost(blueCosts.characterCost)}</strong>
              </span>
              <span>·</span>
              <span>
                {t('match.scoreboard.weaponCostLabel')}{' '}
                <strong className="text-text">{formatCost(blueCosts.weaponCost)}</strong>
              </span>
              <span>·</span>
              <span className="font-semibold text-gold-strong">
                +{formatSeconds(state.sides.blue.costPenaltySeconds)}
              </span>
              {blueRefSec > 0 && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-pyro">
                    {t('match.scoreboard.refLong', { time: formatSeconds(blueRefSec) })}
                  </span>
                </>
              )}
              {blueTotalOvertime > 0 && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-danger">
                    {t('match.scoreboard.overtimeLong', {
                      time: formatSeconds(blueTotalOvertime),
                    })}
                  </span>
                </>
              )}
            </div>
            {render3v3MembersStrip('blue', true)}
          </div>
        </div>

        {/* Trung tâm - Timer & Tên pha */}
        <div className="flex items-center justify-center gap-4 px-4">
          <div className="min-w-20 text-center">
            <div
              className={cn(
                'font-mono text-2xl font-extrabold',
                blueTiming.liveOvertime > 0
                  ? 'text-danger animate-pulse'
                  : blueTiming.consumingReserve
                    ? 'text-gold-strong'
                    : state.status === 'weapon_phase' && state.sides.blue.weaponsLocked
                      ? 'text-sm font-bold text-success'
                      : activeStep?.side === 'blue'
                        ? 'text-hydro'
                        : 'text-text',
              )}
            >
              {blueClock}
            </div>
            {useReserveTime && (state.status === 'drafting' || state.status === 'weapon_phase') && (
              <div
                className={cn(
                  'mt-0.5 font-mono text-[10px] font-bold',
                  blueTiming.consumingReserve
                    ? 'text-gold-strong animate-pulse'
                    : blueTiming.liveReserve <= 0
                      ? 'text-danger'
                      : 'text-muted',
                )}
                title={t('match.scoreboard.reserveTitle')}
              >
                {t('match.scoreboard.reserveShort', { time: formatClock(blueTiming.liveReserve) })}
              </div>
            )}
            <div className="text-[11px] font-semibold text-muted">
              Cost {formatCost(state.sides.blue.totalCost)}
            </div>
          </div>

          <div className="text-center">
            {isBo3 && (
              <div className="mb-0.5 text-[10px] font-extrabold tracking-widest text-gold uppercase">
                {t('match.scoreboard.bo3Upper', {
                  current: state.currentGame ?? 1,
                  max: state.maxGames ?? 3,
                })}
              </div>
            )}
            {is3v3 && (
              <div className="mb-0.5 inline-block rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-black tracking-widest text-amber-300 uppercase">
                {t('match.format3v3Badge')}
              </div>
            )}
            <div className="text-2xl font-black tracking-wider text-gold-strong">{phaseTitle}</div>
            {state.status === 'drafting' && activeStep && (
              <div className="text-[11px] font-semibold text-muted">
                {t('match.scoreboard.step', {
                  current: state.currentStepIndex + 1,
                  total: state.ruleset.draftSteps.length,
                })}
              </div>
            )}
          </div>

          <div className="min-w-20 text-center">
            <div
              className={cn(
                'font-mono text-2xl font-extrabold',
                redTiming.liveOvertime > 0
                  ? 'text-danger animate-pulse'
                  : redTiming.consumingReserve
                    ? 'text-gold-strong'
                    : state.status === 'weapon_phase' && state.sides.red.weaponsLocked
                      ? 'text-sm font-bold text-success'
                      : activeStep?.side === 'red'
                        ? 'text-danger'
                        : 'text-text',
              )}
            >
              {redClock}
            </div>
            {useReserveTime && (state.status === 'drafting' || state.status === 'weapon_phase') && (
              <div
                className={cn(
                  'mt-0.5 font-mono text-[10px] font-bold',
                  redTiming.consumingReserve
                    ? 'text-gold-strong animate-pulse'
                    : redTiming.liveReserve <= 0
                      ? 'text-danger'
                      : 'text-muted',
                )}
                title={t('match.scoreboard.reserveTitle')}
              >
                {t('match.scoreboard.reserveShort', { time: formatClock(redTiming.liveReserve) })}
              </div>
            )}
            <div className="text-[11px] font-semibold text-muted">
              Cost {formatCost(state.sides.red.totalCost)}
            </div>
          </div>
        </div>

        {/* Bên Phải - Red */}
        <div className="flex items-center justify-start gap-3">
          <div className="min-w-0 text-left">
            <div className="flex items-center gap-2">
              {renderPresenceBadge('red')}
              {state.sides.red.player ? (
                <Link
                  to={`/players/${state.sides.red.player.uid}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-w-0 items-center gap-2 hover:text-gold-strong"
                >
                  <h2 className="truncate text-lg font-extrabold uppercase tracking-wide text-text hover:text-gold-strong">
                    {state.sides.red.player.displayName}
                  </h2>
                  <UserAvatar
                    displayName={state.sides.red.player.displayName}
                    avatarUrl={state.sides.red.player.avatarUrl}
                    size="xs"
                  />
                </Link>
              ) : (
                <h2 className="truncate text-lg font-extrabold uppercase tracking-wide text-text">
                  {t('match.scoreboard.empty')}
                </h2>
              )}
              <span className="rounded bg-danger/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-danger">
                Red
              </span>
              {isBo3 && (
                <div
                  className="flex items-center gap-1"
                  title={t('match.scoreboard.bo3WinsTitle', { wins: redSeriesWins })}
                >
                  <span className="mr-0.5 font-mono text-xs font-extrabold text-danger">
                    {redSeriesWins}
                  </span>
                  {Array.from({ length: winsToWin }, (_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'size-2.5 rounded-full border',
                        idx < redSeriesWins
                          ? 'border-danger bg-danger shadow-[0_0_8px_rgba(239,107,107,0.6)]'
                          : 'border-danger/40 bg-transparent',
                      )}
                    />
                  ))}
                </div>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted">
              <span>
                {t('match.scoreboard.charCostLabel')}{' '}
                <strong className="text-text">{formatCost(redCosts.characterCost)}</strong>
              </span>
              <span>·</span>
              <span>
                {t('match.scoreboard.weaponCostLabel')}{' '}
                <strong className="text-text">{formatCost(redCosts.weaponCost)}</strong>
              </span>
              <span>·</span>
              <span className="font-semibold text-gold-strong">
                +{formatSeconds(state.sides.red.costPenaltySeconds)}
              </span>
              {redRefSec > 0 && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-pyro">
                    {t('match.scoreboard.refLong', { time: formatSeconds(redRefSec) })}
                  </span>
                </>
              )}
              {redTotalOvertime > 0 && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-danger">
                    {t('match.scoreboard.overtimeLong', {
                      time: formatSeconds(redTotalOvertime),
                    })}
                  </span>
                </>
              )}
            </div>
            {render3v3MembersStrip('red', false)}
          </div>
          <div>{renderStatusIcon('red', redReadyDone, redActive)}</div>
        </div>
      </div>
    </section>
  )
}
