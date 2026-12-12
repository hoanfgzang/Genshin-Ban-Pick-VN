import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { UserAvatar } from '@/components/ui/UserAvatar'
import type { MatchSide } from '@/domain/ruleset'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { MatchState, User } from '@/services'

interface Props {
  state: MatchState
  user: User | null
  mySide: MatchSide | null
  onSelectSide: (side: MatchSide | null) => void
  onSetReady: (ready: boolean) => void
  onRefreshInventory: () => void
  onOpenInvite?: () => void
}

export function MatchLobbyPhase({
  state,
  user,
  mySide,
  onSelectSide,
  onSetReady,
  onRefreshInventory,
  onOpenInvite,
}: Props) {
  const { t } = useT()
  const canPlay = !!user && !user.isGuest

  const renderSideCard = (side: MatchSide) => {
    const sideState = state.sides[side]
    const player = sideState.player
    const isBlue = side === 'blue'
    const isMine = mySide === side
    const requiredPicks = state.ruleset.draftSteps.filter(
      (s) => s.side === side && s.action === 'pick',
    ).length
    const enoughChars = (player?.ownedCount ?? 0) >= requiredPicks

    return (
      <div
        className={cn(
          'panel flex flex-col justify-between gap-4 p-3.5 sm:p-5',
          isBlue ? 'border-hydro/50' : 'border-danger/50',
        )}
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className={cn('text-base font-extrabold sm:text-lg', isBlue ? 'text-hydro' : 'text-danger')}>
              {isBlue ? t('match.lobby.blueHeader') : t('match.lobby.redHeader')}
            </h2>
            <span className="rounded-full bg-panel-2 px-2.5 py-0.5 text-xs font-semibold text-muted">
              {isBlue ? t('match.lobby.blueOrder') : t('match.lobby.redOrder')}
            </span>
          </div>

          <div className="mt-4 rounded-xl border border-line bg-bg/50 p-4">
            {player ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar
                    displayName={player.displayName}
                    avatarUrl={player.avatarUrl}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <Link
                      to={`/players/${player.uid}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block truncate text-base font-bold text-text hover:text-gold-strong hover:underline"
                    >
                      {player.displayName}
                    </Link>
                    <div className="text-xs text-muted">
                      {t('match.lobby.uidOwnedBefore', { uid: player.uid })}{' '}
                      <strong className="text-text">{player.ownedCount}</strong>{' '}
                      {t('match.lobby.uidOwnedAfter')}
                    </div>
                  </div>
                </div>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-3 py-1 text-xs font-bold',
                    sideState.ready ? 'bg-success/15 text-success' : 'bg-panel-2 text-muted',
                  )}
                >
                  {sideState.ready ? t('match.lobby.ready') : t('match.lobby.notReady')}
                </span>
              </div>
            ) : (
              <div className="py-2 text-center text-sm text-muted">{t('match.lobby.emptySeat')}</div>
            )}
          </div>

          {isMine && !enoughChars && (
            <div className="mt-3 rounded-lg border border-danger/50 bg-danger/10 p-3 text-xs text-danger">
              {t('match.lobby.notEnoughChars', {
                owned: player?.ownedCount ?? 0,
                required: requiredPicks,
              })}{' '}
              <Link to="/profile" className="font-bold underline">
                {t('match.lobby.updateInventory')}
              </Link>
            </div>
          )}

          {state.format === 'bo3' &&
            isMine &&
            enoughChars &&
            (player?.ownedCount ?? 0) < requiredPicks * 3 && (
              <div className="mt-3 rounded-lg border border-gold/40 bg-gold/10 p-3 text-xs text-gold-strong">
                {t('match.lobby.bo3WarnBefore2')}{' '}
                <strong>{requiredPicks * 2}</strong> {t('match.lobby.bo3WarnBetween')}{' '}
                <strong>{requiredPicks * 3}</strong>{' '}
                {t('match.lobby.bo3WarnAfter3', { owned: player?.ownedCount ?? 0 })}
              </div>
            )}
        </div>

        <div className="flex flex-wrap gap-2">
          {!player && canPlay && (
            <>
              <Button
                variant={isBlue ? 'primary' : 'danger'}
                className="flex-1"
                onClick={() => onSelectSide(side)}
              >
                {isBlue ? t('match.lobby.pickBlue') : t('match.lobby.pickRed')}
              </Button>
              {mySide && onOpenInvite && (
                <Button variant="secondary" onClick={onOpenInvite}>
                  {t('invite.button')}
                </Button>
              )}
            </>
          )}
          {isMine && (
            <>
              <Button
                variant={sideState.ready ? 'secondary' : 'primary'}
                className="flex-1"
                disabled={!enoughChars && !sideState.ready}
                onClick={() => onSetReady(!sideState.ready)}
              >
                {sideState.ready ? t('match.lobby.cancelReady') : t('match.lobby.readyAction')}
              </Button>
              <Button variant="ghost" size="sm" onClick={onRefreshInventory}>
                {t('match.lobby.syncInventory')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onSelectSide(null)}>
                {t('match.lobby.leaveSeat')}
              </Button>
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {state.format === 'bo3' && (
        <div className="panel border-gold/35 bg-gold/10 px-4 py-3 text-xs text-text sm:text-sm">
          <strong className="text-gold-strong">{t('match.lobby.bo3BannerLead')}</strong>{' '}
          {t('match.lobby.bo3BannerBody')}
        </div>
      )}

      {!canPlay && (
        <div className="panel border-gold/30 bg-gold/5 p-4 text-sm text-text">
          {t('match.lobby.guestBannerBefore')}{' '}
          <Link to="/login" className="font-bold text-gold-strong underline">
            {t('match.lobby.guestBannerLink')}
          </Link>
          .
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {renderSideCard('blue')}
        {renderSideCard('red')}
      </div>
    </div>
  )
}
