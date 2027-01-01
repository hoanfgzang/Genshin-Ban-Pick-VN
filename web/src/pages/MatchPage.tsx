import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonStyles'
import { FullPageSpinner } from '@/components/ui/Spinner'
import { toast } from '@/components/ui/toast'
import type { MatchSide } from '@/domain/ruleset'
import { resolveCharacterForOwned } from '@/domain/traveler'
import { useAuthStore } from '@/features/auth/authStore'
import { CostCheckerDialog } from '@/features/cost/CostCheckerDialog'
import { BetweenGamesPanel } from '@/features/match/BetweenGamesPanel'
import { DraftSlotsBoard } from '@/features/match/DraftSlotsBoard'
import { DraftStage } from '@/features/match/DraftStage'
import { MatchLobbyPhase } from '@/features/match/MatchLobbyPhase'
import { MatchScoreboardHeader } from '@/features/match/MatchScoreboardHeader'
import { MatchScoringPhase } from '@/features/match/MatchScoringPhase'
import { PostDraftTeamsStage } from '@/features/match/PostDraftTeamsStage'
import { PreviousGamesPicksPanel } from '@/features/match/PreviousGamesPicksPanel'
import { getPriorGames } from '@/features/match/series'
import { TeamChatPanel } from '@/features/match/TeamChatPanel'
import { UndoRequestBanner, WeaponUnlockBanner } from '@/features/match/UndoRequestBanner'
import { useCountdownSeconds, useMatchSocket } from '@/features/match/useMatchSocket'
import { WeaponPickerModal } from '@/features/match/WeaponPickerModal'
import { InvitePlayerDialog } from '@/features/notifications/InvitePlayerDialog'
import { usePreferencesStore } from '@/features/settings/preferencesStore'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { playSoundCue } from '@/lib/sound'
import type { MatchPickSlot, MatchState } from '@/services'

export function MatchPage() {
  const { t } = useT()
  const { code } = useParams<{ code: string }>()
  const user = useAuthStore((s) => s.user)
  const { state, loading, connected, notFound, sendAction, teamChatMessages } = useMatchSocket(code)
  const countdown = useCountdownSeconds(state?.turnDeadlineAt ?? null)
  const [weaponTarget, setWeaponTarget] = useState<{ side: MatchSide; slot: number } | null>(
    null,
  )
  const [draftHover, setDraftHover] = useState<{ stepKey: string; slug: string | null } | null>(
    null,
  )
  const [inviteOpen, setInviteOpen] = useState(false)
  const [costCheckOpen, setCostCheckOpen] = useState(false)
  const prevTurnKeyRef = useRef<string | null>(null)
  const prevCountdownRef = useRef<number | null>(null)

  const currentUserId = user && !user.isGuest ? user.id : null
  const is3v3State = state?.format === '3v3'
  let myTurnSide: MatchSide | null = null
  let myTurnMemberIdx: number | null = null
  if (state && currentUserId) {
    if (is3v3State) {
      for (const sKey of ['blue', 'red'] as const) {
        const hit = (state.sides[sKey].members ?? []).find((m) => m.player?.userId === currentUserId)
        if (hit) {
          myTurnSide = sKey
          myTurnMemberIdx = hit.slotIndex
          break
        }
      }
    } else if (state.sides.blue.player?.userId === currentUserId) {
      myTurnSide = 'blue'
    } else if (state.sides.red.player?.userId === currentUserId) {
      myTurnSide = 'red'
    }
  }
  const isMyCaptainTurn = Boolean(
    state &&
      myTurnSide !== null &&
      (!is3v3State ||
        (state.sides[myTurnSide].player?.userId
          ? state.sides[myTurnSide].player?.userId === currentUserId
          : myTurnMemberIdx === 0)),
  )
  const activeDraftStep =
    state?.status === 'drafting'
      ? (state.ruleset.draftSteps[state.currentStepIndex] ?? null)
      : null
  const isMyDraftTurn = Boolean(
    activeDraftStep && myTurnSide === activeDraftStep.side && isMyCaptainTurn && !state?.paused,
  )
  const turnKey =
    state && activeDraftStep
      ? `${state.currentGame ?? 1}-${state.currentStepIndex}-${isMyDraftTurn ? 'me' : 'other'}`
      : ''

  useEffect(() => {
    const prevKey = prevTurnKeyRef.current
    prevTurnKeyRef.current = turnKey
    if (prevKey === null || prevKey === turnKey) return
    if (isMyDraftTurn && usePreferencesStore.getState().soundEnabled) {
      playSoundCue('turn')
    }
  }, [turnKey, isMyDraftTurn])

  useEffect(() => {
    const prev = prevCountdownRef.current
    prevCountdownRef.current = countdown
    if (!isMyDraftTurn || countdown === null || prev === countdown) return
    if (
      countdown > 0 &&
      countdown <= 5 &&
      usePreferencesStore.getState().soundEnabled
    ) {
      playSoundCue('countdown')
    }
  }, [countdown, isMyDraftTurn])

  if (loading) return <FullPageSpinner label={t('match.connecting')} />

  if (notFound || !state) {
    return (
      <div className="panel mx-auto max-w-md p-8 text-center">
        <h1 className="text-xl font-bold text-danger">{t('match.notFoundTitle')}</h1>
        <p className="mt-2 text-sm text-muted">
          {t('match.notFoundDesc', { code: code ?? '' })}
        </p>
        <Link to="/lobby" className={buttonClass('primary', 'md', 'mt-5')}>
          {t('match.backToLobby')}
        </Link>
      </div>
    )
  }

  const statusLabel = (status: MatchState['status']): string => {
    switch (status) {
      case 'lobby':
        return t('match.status.lobby')
      case 'drafting':
        return t('match.status.drafting')
      case 'weapon_phase':
        return t('match.status.weapon_phase')
      case 'scoring':
        return t('match.status.scoring')
      case 'between_games':
        return t('match.status.between_games')
      case 'finished':
        return t('match.status.finished')
      default:
        return status
    }
  }

  const isAdmin = Boolean(user && !user.isGuest && user.role === 'admin')
  const is3v3 = state.format === '3v3'
  let mySide: MatchSide | null = null
  let myMemberIndex: number | null = null
  if (user && !user.isGuest) {
    if (is3v3) {
      for (const sKey of ['blue', 'red'] as const) {
        const hit = (state.sides[sKey].members ?? []).find((m) => m.player?.userId === user.id)
        if (hit) {
          mySide = sKey
          myMemberIndex = hit.slotIndex
          break
        }
      }
    } else if (state.sides.blue.player?.userId === user.id) {
      mySide = 'blue'
    } else if (state.sides.red.player?.userId === user.id) {
      mySide = 'red'
    }
  }
  const isCaptain = !is3v3
    ? mySide !== null
    : mySide !== null &&
      (state.sides[mySide].player?.userId
        ? state.sides[mySide].player?.userId === user?.id
        : myMemberIndex === 0)

  const seatedUserIds: string[] = is3v3
    ? (['blue', 'red'] as const).flatMap((sKey) =>
        (state.sides[sKey].members ?? [])
          .map((m) => m.player?.userId)
          .filter((id): id is string => Boolean(id)),
      )
    : ([state.sides.blue.player?.userId, state.sides.red.player?.userId].filter(
        Boolean,
      ) as string[])
  const hasEmptySeat = is3v3 ? seatedUserIds.length < 6 : seatedUserIds.length < 2

  const copyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success(t('match.copiedLink', { code: state.code }))
    } catch {
      toast.info(t('match.roomCodeFallback', { code: state.code }))
    }
  }

  const canEditWeaponsForSide = (side: MatchSide): boolean => {
    if (isAdmin) {
      return (
        state.status === 'drafting' ||
        state.status === 'weapon_phase' ||
        state.status === 'scoring'
      )
    }
    return (
      (state.status === 'drafting' || state.status === 'weapon_phase') &&
      mySide === side &&
      !state.sides[side].weaponsLocked &&
      (!is3v3 || isCaptain)
    )
  }

  const canEditWeaponSlot = (side: MatchSide, pick: MatchPickSlot): boolean => {
    if (isAdmin) {
      return (
        state.status === 'drafting' ||
        state.status === 'weapon_phase' ||
        state.status === 'scoring'
      )
    }
    if (
      (state.status !== 'drafting' && state.status !== 'weapon_phase') ||
      mySide !== side ||
      state.sides[side].weaponsLocked
    ) {
      return false
    }
    if (!is3v3) return true
    if (isCaptain) return true
    return pick.assignedMemberIndex === myMemberIndex
  }

  const canReorderSide = (side: MatchSide): boolean => {
    if (isAdmin) {
      return (
        state.status === 'weapon_phase' ||
        state.status === 'scoring' ||
        state.status === 'finished'
      )
    }
    return (
      (state.status === 'weapon_phase' || state.status === 'scoring') &&
      mySide === side &&
      isCaptain
    )
  }

  const activePick: MatchPickSlot | null = weaponTarget
    ? (state.sides[weaponTarget.side].picks[weaponTarget.slot] ?? null)
    : null
  const activeOwnedMapForModal =
    activePick && weaponTarget
      ? is3v3 && activePick.assignedMemberIndex !== null && activePick.assignedMemberIndex !== undefined
        ? state.sides[weaponTarget.side].members?.[activePick.assignedMemberIndex]?.ownedCharacters
        : state.sides[weaponTarget.side].ownedCharacters
      : undefined
  const weaponModalCharacter =
    activePick && weaponTarget
      ? resolveCharacterForOwned(activePick.characterSlug, activeOwnedMapForModal) ?? null
      : null
  const isBo3 = state.format === 'bo3'
  const currentGame = state.currentGame ?? 1
  const priorGames = getPriorGames(state)
  const currentStepKey = state.status === 'drafting' ? `${currentGame}-${state.currentStepIndex}` : ''
  const effectiveHoverSlug =
    state.status === 'drafting'
      ? draftHover?.stepKey === currentStepKey
        ? draftHover.slug
        : (state.hoverCharacterSlug ?? null)
      : null

  const handleDraftHover = (slug: string | null) => {
    setDraftHover({ stepKey: currentStepKey, slug })
    sendAction({ action: 'draft_hover', characterSlug: slug })
  }

  const handleDraftAction = (slug: string | null, useSupachai = false) => {
    setDraftHover(null)
    sendAction({ action: 'draft_pick_or_ban', characterSlug: slug, useSupachai })
  }

  return (
    <div
      className={cn(
        'flex flex-col gap-2.5 sm:gap-3',
        state.status !== 'lobby' &&
          'match-arena-bg rounded-xl border border-line/50 p-2 sm:rounded-2xl sm:p-3 xl:p-4',
      )}
    >
      {/* Thanh phòng gọn */}
      <header className="panel flex flex-wrap items-center justify-between gap-2 border-line/70 bg-bg/75 px-3 py-2 sm:gap-3 sm:px-4 sm:py-2.5">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="hidden text-xs text-muted sm:inline">{t('match.roomLabel')}</span>
            <span className="rounded-md bg-gold/15 px-2 py-0.5 font-mono text-sm font-extrabold tracking-widest text-gold-strong sm:px-2.5 sm:text-base">
              {state.code}
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={copyInviteLink}>
            {t('match.copyInvite')}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setCostCheckOpen(true)}>
            {t('cost.button')}
          </Button>
          {state.status === 'lobby' &&
            Boolean(user && !user.isGuest) &&
            hasEmptySeat && (
              <Button size="sm" variant="primary" onClick={() => setInviteOpen(true)}>
                {t('invite.button')}
              </Button>
            )}
          <span
            className={cn(
              'rounded-md border px-2 py-0.5 text-[11px] font-extrabold',
              is3v3
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                : 'border-gold/40 bg-gold/10 text-gold-strong',
            )}
          >
            {isBo3
              ? t('match.bo3GameBadge', { current: currentGame, max: state.maxGames ?? 3 })
              : is3v3
                ? t('match.format3v3Badge')
                : 'BO1'}
          </span>
          <span className="text-xs text-muted">
            {t('match.rulesetLabel')} <strong className="text-text">{state.rulesetName}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {isAdmin && (
            <span className="rounded-full border border-gold/50 bg-gold/15 px-2.5 py-0.5 text-[11px] font-bold text-gold-strong">
              {t('userMenu.admin')}
            </span>
          )}
          <span className="rounded-full bg-panel-2 px-3 py-1 text-xs font-semibold text-gold-strong">
            {statusLabel(state.status)}
          </span>
          <span
            className={cn(
              'flex items-center gap-1.5 text-xs',
              connected ? 'text-success' : 'text-danger',
            )}
          >
            <span className={cn('size-2 rounded-full', connected ? 'bg-success' : 'bg-danger')} />
            {connected ? t('match.realtime') : t('match.reconnecting')}
          </span>
        </div>
      </header>

      {state.status === 'lobby' && (
        <MatchLobbyPhase
          state={state}
          user={user}
          mySide={mySide}
          myMemberIndex={myMemberIndex}
          onSelectSide={(side, memberIndex) =>
            sendAction({
              action: 'select_side',
              side,
              ...(memberIndex !== undefined ? { memberIndex } : {}),
            })
          }
          onSetReady={(ready) => sendAction({ action: 'set_ready', ready })}
          onRefreshInventory={() => sendAction({ action: 'refresh_inventory' })}
          onOpenInvite={() => setInviteOpen(true)}
        />
      )}

      {state.status !== 'lobby' && (
        <>
          <MatchScoreboardHeader state={state} countdown={countdown} />

          {state.paused && (
            <div
              role="alert"
              className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80 p-4 backdrop-blur-sm"
            >
              <div className="panel flex max-w-xl flex-col items-center gap-3 border-2 border-danger/70 bg-panel/95 px-8 py-8 text-center shadow-2xl">
                <span className="rounded-full border border-danger/50 bg-danger/15 px-3 py-1 text-xs font-extrabold uppercase tracking-widest text-danger">
                  {t('match.pause.badge')}
                </span>
                <h2 className="text-2xl font-black uppercase tracking-wide text-danger sm:text-4xl">
                  {t('match.pause.title')}
                </h2>
                <p className="text-sm text-text sm:text-base">
                  {t('match.pause.desc')}
                </p>
                {typeof state.pausedRemainingSeconds === 'number' && (
                  <div className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-1 font-mono text-xs font-bold text-gold-strong">
                    {t('match.pause.frozenTime', {
                      time: (() => {
                        const sec = Math.max(0, Math.ceil(state.pausedRemainingSeconds))
                        return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
                      })(),
                    })}
                  </div>
                )}
                {state.pausedDisconnectedPlayers && state.pausedDisconnectedPlayers.length > 0 ? (
                  <div className="mt-1 flex flex-wrap justify-center gap-2">
                    {state.pausedDisconnectedPlayers.map((p) => (
                      <span
                        key={`${p.side}-${p.userId}`}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-bold',
                          p.side === 'blue'
                            ? 'border-hydro/50 bg-hydro/15 text-hydro'
                            : 'border-danger/50 bg-danger/15 text-danger',
                        )}
                      >
                        {p.side === 'blue' ? 'BLUE' : 'RED'}
                        {p.memberIndex !== null && p.memberIndex !== undefined
                          ? ` · P${p.memberIndex + 1}`
                          : ''}
                        : {p.displayName}
                      </span>
                    ))}
                  </div>
                ) : (
                  state.pausedDisconnectedSides &&
                  state.pausedDisconnectedSides.length > 0 && (
                    <div className="mt-1 flex flex-wrap justify-center gap-2">
                      {state.pausedDisconnectedSides.map((s) => (
                        <span
                          key={s}
                          className={cn(
                            'rounded-full border px-3 py-1 text-xs font-bold',
                            s === 'blue'
                              ? 'border-hydro/50 bg-hydro/15 text-hydro'
                              : 'border-danger/50 bg-danger/15 text-danger',
                          )}
                        >
                          {s === 'blue' ? 'BLUE' : 'RED'}:{' '}
                          {state.sides[s].player?.displayName ?? '—'}
                        </span>
                      ))}
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {state.status === 'between_games' && (
            <BetweenGamesPanel
              state={state}
              user={user}
              isAdmin={isAdmin}
              onChooseNextSide={(side) => sendAction({ action: 'choose_next_side', side })}
              onSetReady={(ready) => sendAction({ action: 'set_ready', ready })}
              onRefreshInventory={() => sendAction({ action: 'refresh_inventory' })}
            />
          )}

          <DraftSlotsBoard
            state={state}
            countdown={countdown}
            hoverCharacterSlug={effectiveHoverSlug}
            canEditWeaponsForSide={canEditWeaponsForSide}
            onSelectPickSlot={(side, pick) => setWeaponTarget({ side, slot: pick.slot })}
          />

          {(state.status === 'drafting' || state.status === 'weapon_phase') && (
            <UndoRequestBanner
              state={state}
              mySide={mySide}
              isAdmin={isAdmin}
              onRespond={(accept) => sendAction({ action: 'respond_undo', accept })}
              onCancel={() => sendAction({ action: 'cancel_undo_request' })}
            />
          )}

          {(state.status === 'weapon_phase' || state.status === 'scoring') && (
            <WeaponUnlockBanner
              state={state}
              mySide={mySide}
              isAdmin={isAdmin}
              onRespond={(accept) => sendAction({ action: 'respond_weapon_unlock', accept })}
              onCancel={() => sendAction({ action: 'cancel_weapon_unlock_request' })}
            />
          )}

          {state.status === 'drafting' ? (
            <DraftStage
              key={`draft-g${currentGame}`}
              state={state}
              mySide={mySide}
              isCaptain={isCaptain}
              isAdmin={isAdmin}
              countdown={countdown}
              selectedSlug={effectiveHoverSlug}
              onSelectSlug={handleDraftHover}
              onDraftAction={handleDraftAction}
              onSelectPickSlot={(side, pick) => setWeaponTarget({ side, slot: pick.slot })}
              onUndoStep={() => {
                setDraftHover(null)
                sendAction({ action: 'undo_draft_step' })
              }}
              onRequestUndo={() => sendAction({ action: 'request_undo' })}
            />
          ) : state.status === 'weapon_phase' ? (
            <PostDraftTeamsStage
              key={`teams-g${currentGame}`}
              state={state}
              mySide={mySide}
              myMemberIndex={myMemberIndex}
              isCaptain={isCaptain}
              isAdmin={isAdmin}
              canReorderSide={canReorderSide}
              canEditWeaponsForSide={canEditWeaponsForSide}
              canEditWeaponSlot={canEditWeaponSlot}
              onReorderLineup={(side, order) =>
                sendAction({ action: 'reorder_lineup', side, order })
              }
              onSwap3v3Rooms={(side, fromRoom, toRoom) =>
                sendAction({ action: 'swap_3v3_rooms', side, fromRoom, toRoom })
              }
              onSelectWeaponSlot={(side, pick) => setWeaponTarget({ side, slot: pick.slot })}
              onLockWeapons={() => sendAction({ action: 'lock_weapons' })}
              onRefreshInventory={() => sendAction({ action: 'refresh_inventory' })}
              onRequestWeaponUnlock={() => sendAction({ action: 'request_weapon_unlock' })}
              onUseSignora={() => sendAction({ action: 'use_signora' })}
              onUndoStep={() => sendAction({ action: 'undo_draft_step' })}
              onRequestUndo={() => sendAction({ action: 'request_undo' })}
            />
          ) : (
            <>
              <div className="order-1 xl:order-2">
                <MatchScoringPhase
                  key={`scoring-g${currentGame}-${mySide ?? 'spec'}-${myMemberIndex ?? 'cap'}`}
                  state={state}
                  mySide={mySide}
                  myMemberIndex={myMemberIndex}
                  isCaptain={isCaptain}
                  isAdmin={isAdmin}
                  onSubmitScores={(side, chambers) => sendAction({ action: 'submit_scores', side, chambers })}
                  onUpdateChamberDraft={(side, chambers) =>
                    sendAction({ action: 'update_chamber_draft', side, chambers })
                  }
                  onRequestWeaponUnlock={() => sendAction({ action: 'request_weapon_unlock' })}
                />
              </div>
              <div className="order-2 xl:order-1">
                <PostDraftTeamsStage
                  key={`teams-g${currentGame}`}
                  state={state}
                  mySide={mySide}
                  myMemberIndex={myMemberIndex}
                  isCaptain={isCaptain}
                  isAdmin={isAdmin}
                  canReorderSide={canReorderSide}
                  canEditWeaponsForSide={canEditWeaponsForSide}
                  canEditWeaponSlot={canEditWeaponSlot}
                  onReorderLineup={(side, order) =>
                    sendAction({ action: 'reorder_lineup', side, order })
                  }
                  onSwap3v3Rooms={(side, fromRoom, toRoom) =>
                    sendAction({ action: 'swap_3v3_rooms', side, fromRoom, toRoom })
                  }
                  onSelectWeaponSlot={(side, pick) => setWeaponTarget({ side, slot: pick.slot })}
                  onLockWeapons={() => sendAction({ action: 'lock_weapons' })}
                  onRefreshInventory={() => sendAction({ action: 'refresh_inventory' })}
                  onRequestWeaponUnlock={() => sendAction({ action: 'request_weapon_unlock' })}
                  onUseSignora={() => sendAction({ action: 'use_signora' })}
                  onUndoStep={() => sendAction({ action: 'undo_draft_step' })}
                  onRequestUndo={() => sendAction({ action: 'request_undo' })}
                />
              </div>
            </>
          )}

          {isBo3 && priorGames.length > 0 && (
            <div className="order-3">
              <PreviousGamesPicksPanel state={state} />
            </div>
          )}
        </>
      )}

      <WeaponPickerModal
        key={
          weaponTarget && activePick
            ? `${weaponTarget.side}-${weaponTarget.slot}-${activePick.weaponSlug ?? 'none'}-${activePick.refinement}`
            : 'closed'
        }
        open={Boolean(weaponTarget && activePick)}
        character={weaponModalCharacter}
        pick={activePick}
        costRules={state.ruleset.costRules}
        initialWeaponSlug={activePick?.weaponSlug ?? null}
        initialRefinement={activePick?.refinement ?? 1}
        onSelectCharacterCustomCost={(customCostId) => {
          if (!weaponTarget || !activePick) return
          sendAction({
            action: 'set_character_custom_cost',
            side: weaponTarget.side,
            slot: activePick.slot,
            customCostId,
          })
        }}
        onSelect={(weaponSlug, refinement, weaponCustomCostId) => {
          if (!weaponTarget || !activePick) return
          sendAction({
            action: 'set_weapon',
            side: weaponTarget.side,
            slot: activePick.slot,
            weaponSlug,
            refinement,
            weaponCustomCostId,
          })
        }}
        onClose={() => setWeaponTarget(null)}
      />

      {state.status === 'lobby' && Boolean(user && !user.isGuest) && (
        <InvitePlayerDialog
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          matchCode={state.code}
          excludeUserIds={seatedUserIds}
        />
      )}

      <CostCheckerDialog
        mode="match"
        open={costCheckOpen}
        onOpenChange={setCostCheckOpen}
        state={state}
        mySide={mySide}
        myMemberIndex={myMemberIndex}
      />

      {is3v3 && mySide !== null && user && !user.isGuest && state.status !== 'finished' && (
        <TeamChatPanel
          key={`team-chat-${state.code}-${mySide}`}
          side={mySide}
          currentUserId={user.id}
          messages={teamChatMessages}
          onSend={(content) => sendAction({ action: 'send_team_chat', content })}
        />
      )}
    </div>
  )
}
