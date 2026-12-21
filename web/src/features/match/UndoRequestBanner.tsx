import { Button } from '@/components/ui/Button'
import { getCharacter } from '@/domain/characters'
import type { MatchSide } from '@/domain/ruleset'
import { getCharacterName, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { MatchState } from '@/services'

interface Props {
  state: MatchState
  mySide: MatchSide | null
  isAdmin: boolean
  onRespond: (accept: boolean) => void
  onCancel: () => void
}

export function UndoRequestBanner({ state, mySide, isAdmin, onRespond, onCancel }: Props) {
  const { t, locale } = useT()
  const req = state.undoRequest
  if (!req) return null

  const requesterName = state.sides[req.requesterSide].player?.displayName
  const sideLabel = req.requesterSide === 'blue' ? t('common.blueTeam') : t('common.redTeam')
  const targetChar = req.targetCharacterSlug ? getCharacter(req.targetCharacterSlug) : undefined
  const charName = req.targetCharacterSlug
    ? targetChar
      ? getCharacterName(targetChar, locale)
      : req.targetCharacterSlug
    : t('match.board.skip')
  const isOpponent = Boolean(mySide && mySide !== req.requesterSide)
  const isRequester = Boolean(mySide && mySide === req.requesterSide)

  return (
    <div
      role="status"
      className={cn(
        'panel flex flex-wrap items-center justify-between gap-3 border-gold/60 bg-gold/10 px-4 py-2.5 text-xs sm:text-sm',
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5 text-text">
        <span
          className={cn(
            'rounded px-1.5 py-0.5 text-[11px] font-extrabold uppercase',
            req.requesterSide === 'blue' ? 'bg-hydro/20 text-hydro' : 'bg-danger/20 text-danger',
          )}
        >
          {sideLabel}
        </span>
        {requesterName && <strong className="text-text">{requesterName}</strong>}
        <span className="text-muted">{t('match.undo.requesting')}</span>
        <strong className="text-gold-strong">
          #{req.targetStepNumber} ({req.targetAction.toUpperCase()} · {charName})
        </strong>
        {req.stepsToRevert > 1 && (
          <span className="text-muted">
            {t('match.undo.stepsCount', { count: req.stepsToRevert })}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isOpponent && (
          <>
            <Button size="sm" variant="primary" onClick={() => onRespond(true)}>
              {t('match.undo.accept')}
            </Button>
            <Button size="sm" variant="danger" onClick={() => onRespond(false)}>
              {t('match.undo.reject')}
            </Button>
          </>
        )}

        {isRequester && (
          <>
            <span className="text-xs font-medium text-gold-strong">{t('match.undo.waiting')}</span>
            <Button size="sm" variant="ghost" onClick={onCancel}>
              {t('match.undo.cancel')}
            </Button>
          </>
        )}

        {isAdmin && !isOpponent && !isRequester && (
          <>
            <span className="text-xs text-muted">{t('match.undo.waitingNoEllipsis')}</span>
            <Button size="sm" variant="primary" onClick={() => onRespond(true)}>
              {t('match.undo.adminAccept')}
            </Button>
            <Button size="sm" variant="danger" onClick={() => onRespond(false)}>
              {t('match.undo.adminReject')}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

export function WeaponUnlockBanner({ state, mySide, isAdmin, onRespond, onCancel }: Props) {
  const { t } = useT()
  const req = state.weaponUnlockRequest
  if (!req) return null

  const requesterName = state.sides[req.requesterSide].player?.displayName
  const sideLabel = req.requesterSide === 'blue' ? t('common.blueTeam') : t('common.redTeam')
  const isOpponent = Boolean(mySide && mySide !== req.requesterSide)
  const isRequester = Boolean(mySide && mySide === req.requesterSide)

  return (
    <div
      role="status"
      className="panel flex flex-wrap items-center justify-between gap-3 border-gold/60 bg-gold/10 px-4 py-2.5 text-xs sm:text-sm"
    >
      <div className="flex flex-wrap items-center gap-1.5 text-text">
        <span
          className={cn(
            'rounded px-1.5 py-0.5 text-[11px] font-extrabold uppercase',
            req.requesterSide === 'blue' ? 'bg-hydro/20 text-hydro' : 'bg-danger/20 text-danger',
          )}
        >
          {sideLabel}
        </span>
        {requesterName && <strong className="text-text">{requesterName}</strong>}
        <span className="text-muted">{t('match.teams.weaponUnlockRequesting')}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isOpponent && (
          <>
            <Button size="sm" variant="primary" onClick={() => onRespond(true)}>
              {t('match.teams.weaponUnlockAccept')}
            </Button>
            <Button size="sm" variant="danger" onClick={() => onRespond(false)}>
              {t('match.teams.weaponUnlockReject')}
            </Button>
          </>
        )}

        {isRequester && (
          <>
            <span className="text-xs font-medium text-gold-strong">
              {t('match.teams.weaponUnlockWaiting')}
            </span>
            <Button size="sm" variant="ghost" onClick={onCancel}>
              {t('match.teams.weaponUnlockCancel')}
            </Button>
          </>
        )}

        {isAdmin && !isOpponent && !isRequester && (
          <>
            <span className="text-xs text-muted">{t('match.teams.weaponUnlockWaiting')}</span>
            <Button size="sm" variant="primary" onClick={() => onRespond(true)}>
              {t('match.teams.weaponUnlockAccept')}
            </Button>
            <Button size="sm" variant="danger" onClick={() => onRespond(false)}>
              {t('match.teams.weaponUnlockReject')}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
