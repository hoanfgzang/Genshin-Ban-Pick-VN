import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { UserAvatar } from '@/components/ui/UserAvatar'
import type { MatchSide } from '@/domain/ruleset'
import { getCharacter } from '@/domain/characters'
import { formatCost, round2 } from '@/domain/cost'
import { getWeapon } from '@/domain/weapons'
import { getCharacterName, getWeaponName, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { MatchPickSlot, MatchState } from '@/services'
import { DualRosterGrid } from './DualRosterGrid'
import {
  normalizeLineup,
  splitIntoTeams,
  swapLineupPositions,
  swapTeams,
  TEAM_SIZE,
} from './lineup'
import { TeamSlotCard } from './TeamSlotCard'

interface Props {
  state: MatchState
  mySide: MatchSide | null
  myMemberIndex?: number | null
  isCaptain?: boolean
  isAdmin: boolean
  canReorderSide: (side: MatchSide) => boolean
  canEditWeaponsForSide: (side: MatchSide) => boolean
  canEditWeaponSlot?: (side: MatchSide, pick: MatchPickSlot) => boolean
  onReorderLineup: (side: MatchSide, order: number[]) => void
  onSwap3v3Rooms?: (side: MatchSide, fromRoom: number, toRoom: number) => void
  onSelectWeaponSlot: (side: MatchSide, pick: MatchPickSlot) => void
  onLockWeapons: () => void
  onRefreshInventory?: () => void
  onRequestWeaponUnlock?: () => void
  onUseSignora?: () => void
  onUndoStep: () => void
  onRequestUndo: () => void
}

export function PostDraftTeamsStage({
  state,
  mySide,
  myMemberIndex = null,
  isCaptain = true,
  isAdmin,
  canReorderSide,
  canEditWeaponsForSide,
  canEditWeaponSlot,
  onReorderLineup,
  onSwap3v3Rooms,
  onSelectWeaponSlot,
  onLockWeapons,
  onRefreshInventory,
  onRequestWeaponUnlock,
  onUseSignora,
  onUndoStep,
  onRequestUndo,
}: Props) {
  const { t, locale } = useT()
  const is3v3 = state.format === '3v3'
  const [swapSource, setSwapSource] = useState<{ side: MatchSide; lineupIndex: number } | null>(null)
  const [dragState, setDragState] = useState<{
    side: MatchSide
    fromIndex: number
    overIndex: number | null
  } | null>(null)
  const [roomDragState, setRoomDragState] = useState<{
    side: MatchSide
    fromRoom: number
    overRoom: number | null
  } | null>(null)
  const [showRosters, setShowRosters] = useState(false)
  const [revealDone, setRevealDone] = useState(false)
  const [teamTabOverride, setTeamTabOverride] = useState<{
    status: string
    tab: 'blue' | 'red' | 'both'
  } | null>(null)
  const maxSideCards = Math.max(state.sides.blue.picks.length, state.sides.red.picks.length, 1)
  const tabScopeKey = `${state.currentGame ?? 1}-${state.status}-${mySide ?? 'spec'}`
  const defaultTeamTab: 'blue' | 'red' | 'both' =
    state.status === 'weapon_phase' && mySide ? mySide : 'both'
  const mobileTeamTab: 'blue' | 'red' | 'both' =
    teamTabOverride?.status === tabScopeKey ? teamTabOverride.tab : defaultTeamTab

  useEffect(() => {
    if (revealDone) return
    const timer = window.setTimeout(() => setRevealDone(true), (maxSideCards - 1) * 65 + 480)
    return () => window.clearTimeout(timer)
  }, [revealDone, maxSideCards])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSwapSource(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const handleCharacterClick = (side: MatchSide, lineupIndex: number, order: number[]) => {
    if (!canReorderSide(side)) return
    if (!swapSource || swapSource.side !== side) {
      setSwapSource({ side, lineupIndex })
      return
    }
    if (swapSource.lineupIndex === lineupIndex) {
      setSwapSource(null)
      return
    }
    const nextOrder = swapLineupPositions(order, swapSource.lineupIndex, lineupIndex)
    setSwapSource(null)
    onReorderLineup(side, nextOrder)
  }

  const renderSideTeams = (side: MatchSide) => {
    const sideState = state.sides[side]
    const isBlue = side === 'blue'
    const canReorder = canReorderSide(side)
    const canEditWeapon = canEditWeaponsForSide(side)
    const order = normalizeLineup(sideState.picks.length, sideState.lineup)
    const teams = splitIntoTeams(order, TEAM_SIZE)
    const useStagger = teams.length === 2
    const visibleMobile = mobileTeamTab === 'both' || mobileTeamTab === side

    const render3v3Rooms = () => {
      const members = sideState.members ?? []
      return (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((roomIdx) => {
            const member = members[roomIdx]
            const roomStart = roomIdx * 8
            const roomOrder = order.slice(roomStart, roomStart + 8)
            const roomPicks = roomOrder
              .map((idx) => sideState.picks[idx])
              .filter((p): p is MatchPickSlot => Boolean(p))
            const roomCost = round2(roomPicks.reduce((sum, p) => sum + p.totalSlotCost, 0))
            const missingCount = roomPicks.filter((p) => p.isOwnedByMember === false).length
            const isMyRoom = mySide === side && myMemberIndex === roomIdx
            const topSlots = roomOrder.slice(0, 4)
            const botSlots = roomOrder.slice(4, 8)
            const ownedForRoom = member?.ownedCharacters ?? sideState.ownedCharacters
            const isCaptainMember = Boolean(
              member?.player &&
                sideState.player &&
                member.player.userId === sideState.player.userId,
            )
            const canDragRoom = Boolean(canReorder && onSwap3v3Rooms && member?.player)
            const isRoomDragSource =
              roomDragState?.side === side && roomDragState.fromRoom === roomIdx
            const isRoomDropTarget =
              roomDragState?.side === side &&
              roomDragState.overRoom === roomIdx &&
              roomDragState.fromRoom !== roomIdx

            return (
              <div
                key={`${side}-room-${roomIdx}`}
                onDragOver={(e) => {
                  if (!roomDragState || roomDragState.side !== side) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (roomDragState.overRoom !== roomIdx) {
                    setRoomDragState((cur) => (cur ? { ...cur, overRoom: roomIdx } : null))
                  }
                }}
                onDrop={(e) => {
                  if (!roomDragState || roomDragState.side !== side) return
                  e.preventDefault()
                  const fromRoom = roomDragState.fromRoom
                  setRoomDragState(null)
                  if (fromRoom !== roomIdx) {
                    onSwap3v3Rooms?.(side, fromRoom, roomIdx)
                  }
                }}
                className={cn(
                  'rounded-xl border bg-bg/45 p-2.5 transition-colors sm:p-3',
                  missingCount > 0 ? 'border-danger/55' : 'border-line/70',
                  isRoomDragSource && 'opacity-60',
                  isRoomDropTarget && 'border-gold bg-gold/10 ring-2 ring-gold/80',
                )}
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-line/50 pb-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn(
                        'shrink-0 rounded px-2 py-0.5 text-[11px] font-extrabold uppercase',
                        isCaptainMember
                          ? 'bg-gold/20 text-gold-strong'
                          : 'bg-panel-2 text-text',
                      )}
                    >
                      {t('match.teams.roomLabel', { n: roomIdx + 1 })}
                      {isCaptainMember ? ` · ${t('match.teams.captainShort')}` : ''}
                    </span>
                    {member?.player && (
                      <div
                        draggable={canDragRoom}
                        title={canDragRoom ? t('match.teams.dragRoomHint') : undefined}
                        onDragStart={
                          canDragRoom
                            ? (e) => {
                                e.stopPropagation()
                                e.dataTransfer.effectAllowed = 'move'
                                e.dataTransfer.setData('text/plain', `room:${side}:${roomIdx}`)
                                setSwapSource(null)
                                setDragState(null)
                                setRoomDragState({ side, fromRoom: roomIdx, overRoom: null })
                              }
                            : undefined
                        }
                        onDragEnd={canDragRoom ? () => setRoomDragState(null) : undefined}
                        className={cn(
                          'flex min-w-0 items-center gap-1.5',
                          canDragRoom &&
                            'cursor-grab rounded-md border border-line/70 bg-panel-2/80 px-2 py-0.5 transition-colors hover:border-gold/70 active:cursor-grabbing',
                        )}
                      >
                        {canDragRoom && (
                          <span
                            aria-hidden="true"
                            className="shrink-0 text-[11px] leading-none text-muted select-none"
                          >
                            ⋮⋮
                          </span>
                        )}
                        <UserAvatar
                          displayName={member.player.displayName}
                          avatarUrl={member.player.avatarUrl}
                          size="xs"
                        />
                        <span className="truncate text-xs font-bold text-text">
                          {member.player.displayName}
                        </span>
                      </div>
                    )}
                    <span className="rounded bg-panel-2 px-1.5 py-0.5 font-mono text-[11px] font-bold text-gold-strong">
                      {formatCost(roomCost)} cost
                    </span>
                    {missingCount > 0 && (
                      <span className="rounded border border-danger/50 bg-danger/15 px-1.5 py-0.5 text-[10px] font-bold text-danger">
                        {t('match.teams.missingCountBadge', { count: missingCount })}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {state.status === 'weapon_phase' &&
                      isMyRoom &&
                      !sideState.weaponsLocked &&
                      onRefreshInventory && (
                        <Button size="sm" variant="ghost" onClick={onRefreshInventory}>
                          {t('match.lobby.syncInventory')}
                        </Button>
                      )}
                    {canReorder && roomOrder.length > 4 && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSwapSource(null)
                          onReorderLineup(
                            side,
                            swapTeams(order, roomIdx * 2, roomIdx * 2 + 1, TEAM_SIZE),
                          )
                        }}
                      >
                        {t('match.teams.swapHalves')}
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                  {[
                    { label: t('match.teams.half1'), slots: topSlots, offset: 0 },
                    { label: t('match.teams.half2'), slots: botSlots, offset: 4 },
                  ].map((half, halfIdx) => (
                    <div key={halfIdx} className="flex flex-col gap-1.5">
                      <div
                        className={cn(
                          'flex items-center justify-between text-[11px] font-bold tracking-wider uppercase',
                          isBlue ? 'text-hydro' : 'text-danger',
                        )}
                      >
                        <span>{half.label}</span>
                        <span className="text-[10px] font-medium text-muted">
                          {t('match.teams.charCount', { count: half.slots.length })}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                        {half.slots.map((pickIndex, posInHalf) => {
                          const lineupIndex = roomStart + half.offset + posInHalf
                          const pick = sideState.picks[pickIndex]
                          if (!pick) return null
                          const slotCanEdit = canEditWeaponSlot
                            ? canEditWeaponSlot(side, pick)
                            : canEditWeapon
                          const isSelectedForSwap =
                            swapSource?.side === side && swapSource.lineupIndex === lineupIndex
                          const isDropTarget =
                            dragState?.side === side &&
                            dragState.overIndex === lineupIndex &&
                            dragState.fromIndex !== lineupIndex

                          return (
                            <TeamSlotCard
                              key={pick.slot}
                              pick={pick}
                              slotInTeam={posInHalf + 1}
                              ownedCharacters={ownedForRoom}
                              costRules={state.ruleset.costRules}
                              canReorder={canReorder}
                              canEditWeapon={slotCanEdit}
                              isSelectedForSwap={isSelectedForSwap}
                              isDropTarget={isDropTarget}
                              onClickCharacter={() => handleCharacterClick(side, lineupIndex, order)}
                              onDragStart={(e) => {
                                e.dataTransfer.effectAllowed = 'move'
                                e.dataTransfer.setData('text/plain', `${side}:${lineupIndex}`)
                                setSwapSource(null)
                                setRoomDragState(null)
                                setDragState({ side, fromIndex: lineupIndex, overIndex: null })
                              }}
                              onDragOver={(e) => {
                                if (!dragState || dragState.side !== side) return
                                e.preventDefault()
                                e.dataTransfer.dropEffect = 'move'
                                if (dragState.overIndex !== lineupIndex) {
                                  setDragState((cur) =>
                                    cur ? { ...cur, overIndex: lineupIndex } : null,
                                  )
                                }
                              }}
                              onDrop={(e) => {
                                e.preventDefault()
                                if (!dragState || dragState.side !== side) return
                                const fromIdx = dragState.fromIndex
                                setDragState(null)
                                if (fromIdx !== lineupIndex) {
                                  onReorderLineup(
                                    side,
                                    swapLineupPositions(order, fromIdx, lineupIndex),
                                  )
                                }
                              }}
                              onDragEnd={() => setDragState(null)}
                              onClickWeapon={() => onSelectWeaponSlot(side, pick)}
                            />
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )
    }

    return (
      <section
        className={cn(
          'panel min-w-0 flex-col gap-2 border-line/75 bg-bg/65 sm:gap-3 sm:p-3.5',
          mobileTeamTab === 'both' ? 'p-1.5 md:p-3.5' : 'p-2.5',
          visibleMobile ? 'flex' : 'hidden md:flex',
          isBlue ? 'border-hydro/40' : 'border-danger/40',
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-2 md:min-h-11 xl:min-h-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'rounded px-2 py-0.5 text-[11px] font-extrabold uppercase',
                isBlue ? 'bg-hydro/20 text-hydro' : 'bg-danger/20 text-danger',
              )}
            >
              {isBlue ? t('match.teams.blueBadge') : t('match.teams.redBadge')}
            </span>
            <strong className="text-sm text-text">{sideState.player?.displayName ?? '—'}</strong>
            {canReorder && (
              <span className="rounded bg-gold/15 px-2 py-0.5 text-[10px] font-semibold text-gold-strong">
                {isAdmin && mySide !== side
                  ? t('match.teams.adminReorder')
                  : t('match.teams.reorderHint')}
              </span>
            )}
          </div>

          {!is3v3 && canReorder && teams.length >= 2 && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setSwapSource(null)
                onReorderLineup(side, swapTeams(order, 0, 1))
              }}
            >
              {t('match.teams.swapHalves')}
            </Button>
          )}
        </div>

        {is3v3 ? (
          render3v3Rooms()
        ) : (
          <div
            className={cn(
              'grid gap-4',
              teams.length >= 2 ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1',
            )}
          >
          {teams.map((teamSlots, teamIdx) => {
            const label =
              teamIdx === 0
                ? t('match.teams.half1')
                : teamIdx === 1
                  ? t('match.teams.half2')
                  : t('match.teams.teamN', { n: teamIdx + 1 })
            const labelOnTop = isBlue ? teamIdx % 2 === 1 : teamIdx % 2 === 0
            const staggerTop = useStagger && labelOnTop ? 'xl:mt-5' : ''

            const labelBadge = (
              <div
                className={cn(
                  'flex items-center justify-between gap-2 border-b border-line/40 pb-1 text-xs font-extrabold tracking-wider uppercase xl:justify-center xl:border-b-0 xl:pb-0',
                  isBlue ? 'text-hydro' : 'text-danger',
                )}
              >
                <span>{label}</span>
                <span className="text-[10px] font-medium text-muted">
                  {t('match.teams.charCount', { count: teamSlots.length })}
                </span>
              </div>
            )

            return (
              <div key={teamIdx} className={cn('flex flex-col gap-2', staggerTop)}>
                <div className={cn(!labelOnTop && 'xl:hidden')}>{labelBadge}</div>
                <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                  {teamSlots.map((pickIndex, posInTeam) => {
                    const lineupIndex = teamIdx * TEAM_SIZE + posInTeam
                    const pick = sideState.picks[pickIndex]
                    if (!pick) return null
                    const isSelectedForSwap =
                      swapSource?.side === side && swapSource.lineupIndex === lineupIndex
                    const isDropTarget =
                      dragState?.side === side &&
                      dragState.overIndex === lineupIndex &&
                      dragState.fromIndex !== lineupIndex
                    const totalSideCards = order.length
                    const revealOrder = isBlue ? totalSideCards - 1 - lineupIndex : lineupIndex

                    return (
                      <div
                        key={pick.slot}
                        className={cn(
                          'min-w-0',
                          !revealDone && (isBlue ? 'team-card-reveal-blue' : 'team-card-reveal-red'),
                        )}
                        style={!revealDone ? { animationDelay: `${revealOrder * 65}ms` } : undefined}
                      >
                        <TeamSlotCard
                          pick={pick}
                          slotInTeam={posInTeam + 1}
                          ownedCharacters={sideState.ownedCharacters}
                          costRules={state.ruleset.costRules}
                          canReorder={canReorder}
                          canEditWeapon={canEditWeapon}
                          isSelectedForSwap={isSelectedForSwap}
                          isDropTarget={isDropTarget}
                          onClickCharacter={() => handleCharacterClick(side, lineupIndex, order)}
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = 'move'
                            e.dataTransfer.setData('text/plain', `${side}:${lineupIndex}`)
                            setSwapSource(null)
                            setDragState({ side, fromIndex: lineupIndex, overIndex: null })
                          }}
                          onDragOver={(e) => {
                            if (!dragState || dragState.side !== side) return
                            e.preventDefault()
                            e.dataTransfer.dropEffect = 'move'
                            if (dragState.overIndex !== lineupIndex) {
                              setDragState((cur) => (cur ? { ...cur, overIndex: lineupIndex } : null))
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault()
                            if (!dragState || dragState.side !== side) return
                            const fromIdx = dragState.fromIndex
                            setDragState(null)
                            if (fromIdx !== lineupIndex) {
                              onReorderLineup(side, swapLineupPositions(order, fromIdx, lineupIndex))
                            }
                          }}
                          onDragEnd={() => setDragState(null)}
                          onClickWeapon={() => onSelectWeaponSlot(side, pick)}
                        />
                      </div>
                    )
                  })}
                </div>
                {!labelOnTop && <div className="hidden xl:block">{labelBadge}</div>}
              </div>
            )
          })}
          </div>
        )}

        {sideState.picks.some((p) => p.characterCustomCostNote || p.weaponCustomCostNote) && (
          <div className="rounded-lg border border-hydro/35 bg-hydro/5 px-3 py-2 text-[11px]">
            <div className="mb-1 font-bold text-hydro">{t('match.teams.customCostApplied')}</div>
            <ul className="space-y-0.5 text-text">
              {sideState.picks.flatMap((p) => {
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

  const swapCharName = (() => {
    if (!swapSource) return null
    const order = normalizeLineup(
      state.sides[swapSource.side].picks.length,
      state.sides[swapSource.side].lineup,
    )
    const pickIdx = order[swapSource.lineupIndex]
    const pick = state.sides[swapSource.side].picks[pickIdx]
    if (!pick) return null
    const ch = getCharacter(pick.characterSlug)
    return ch ? getCharacterName(ch, locale) : pick.characterSlug
  })()

  const mySideState = mySide ? state.sides[mySide] : null
  const totalPicks = mySideState?.picks.length ?? 0
  const filledWeapons = mySideState?.picks.filter((p) => Boolean(p.weaponSlug)).length ?? 0
  const canLock = Boolean(mySideState && !mySideState.weaponsLocked && (!is3v3 || isCaptain))
  const myMissingCount =
    is3v3 && mySideState
      ? mySideState.picks.filter((p) => p.isOwnedByMember === false).length
      : 0
  const myUserId = mySideState?.player?.userId
  const signoraUsedByMe = Boolean(
    mySideState?.signoraUsedThisGame ||
      (myUserId && (state.signoraUsedUserIds ?? []).includes(myUserId)),
  )
  const canActivateSignora = Boolean(
    state.status === 'weapon_phase' &&
      state.ruleset.enableSignora &&
      mySideState &&
      (!is3v3 || isCaptain) &&
      !mySideState.weaponsLocked &&
      !signoraUsedByMe &&
      onUseSignora,
  )

  return (
    <div className="flex flex-col gap-3">
      {swapSource && swapCharName && (
        <div
          role="status"
          className="panel flex flex-wrap items-center justify-between gap-2 border-gold/60 bg-gold/10 px-4 py-2 text-xs text-text"
        >
          <span>
            {t('match.teams.swapStatusBefore')}{' '}
            <strong className="text-gold-strong">{swapCharName}</strong>{' '}
            {t('match.teams.swapStatusMiddle')}{' '}
            <kbd className="rounded bg-bg px-1.5 py-0.5">Esc</kbd>{' '}
            {t('match.teams.swapStatusAfter')}
          </span>
          <Button size="sm" variant="ghost" onClick={() => setSwapSource(null)}>
            {t('match.teams.cancelSelect')}
          </Button>
        </div>
      )}

      {/* Thanh hành động: Khóa vũ khí (khi ở weapon_phase) + Nút ROSTERS (trên ở mobile/iPad, dưới ở desktop) */}
      <div className="panel order-1 flex flex-wrap items-center justify-between gap-2.5 border-line/70 bg-bg/65 px-3 py-2 sm:gap-3 sm:px-4 sm:py-2.5 xl:order-2">
        <div className="text-xs text-muted">
          {state.status === 'weapon_phase' ? (
            mySideState ? (
              <span>
                {t('match.teams.weaponsSelected')}{' '}
                <strong className={filledWeapons === totalPicks ? 'text-success' : 'text-gold-strong'}>
                  {filledWeapons} / {totalPicks}
                </strong>{' '}
                <span className="text-muted">{t('match.teams.weaponsDefaultHint')}</span>
                {isAdmin && t('match.teams.adminCanEditBoth')}
              </span>
            ) : (
              <span>
                {isAdmin ? t('match.teams.adminWeaponMode') : t('match.teams.waitingWeapons')}
              </span>
            )
          ) : (
            <span>
              {isAdmin
                ? t('match.teams.adminPostMode')
                : state.status === 'scoring'
                  ? t('match.teams.scoringHint')
                  : state.status === 'between_games'
                    ? t('match.teams.betweenGamesHint')
                    : t('match.teams.finishedHint')}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {state.status === 'weapon_phase' && isAdmin && (
            <Button size="sm" variant="secondary" onClick={onUndoStep}>
              {t('match.teams.adminUndoToDraft')}
            </Button>
          )}
          {state.status === 'weapon_phase' && !isAdmin && mySide && (!is3v3 || isCaptain) && (
            <Button
              size="sm"
              variant="secondary"
              disabled={Boolean(state.undoRequest)}
              onClick={onRequestUndo}
            >
              {state.undoRequest?.requesterSide === mySide
                ? t('match.draft.waitingUndo')
                : t('match.draft.requestUndo')}
            </Button>
          )}
          {state.status === 'weapon_phase' && myMissingCount > 0 && (
            <span className="rounded-lg border border-danger/55 bg-danger/10 px-2.5 py-1 text-xs font-bold text-danger">
              {t('match.teams.missingWarningLock', { count: myMissingCount })}
            </span>
          )}
          {state.status === 'weapon_phase' && canActivateSignora && (
            <Button size="sm" variant="secondary" onClick={onUseSignora}>
              {t('match.teams.signoraBtn')}
            </Button>
          )}
          {state.ruleset.enableSignora && mySideState?.signoraUsedThisGame && (
            <span className="rounded-lg border border-gold/50 bg-gold/15 px-2.5 py-1 text-xs font-bold text-gold-strong">
              {t('match.teams.signoraActiveBadge')}
            </span>
          )}
          {state.status === 'weapon_phase' && mySideState && (
            mySideState.weaponsLocked ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg border border-success/40 bg-success/10 px-3 py-1.5 text-xs font-bold text-success">
                  {t('match.teams.weaponsLockedWaiting')}
                </span>
                {onRequestWeaponUnlock && (!is3v3 || isCaptain) && (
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
            ) : !is3v3 || isCaptain ? (
              <Button size="sm" variant="primary" disabled={!canLock} onClick={onLockWeapons}>
                {t('match.teams.lockAndScore')}
              </Button>
            ) : (
              <span className="rounded-lg border border-line bg-bg/60 px-2.5 py-1 text-xs text-muted">
                {t('match.teams.waitingCaptainLock')}
              </span>
            )
          )}

          <Button
            size="sm"
            variant={showRosters ? 'secondary' : 'ghost'}
            onClick={() => setShowRosters((v) => !v)}
            className="border border-line font-bold tracking-wider uppercase"
          >
            {t('match.teams.rostersButton')} {showRosters ? '⌃' : '⌄'}
          </Button>
        </div>
      </div>

      {/* Bộ chuyển nhanh giữa 2 đội hình trên Mobile (< md) */}
      <div
        role="tablist"
        aria-label={t('match.teams.tabsAria')}
        className="order-2 grid min-h-11 grid-cols-3 gap-1 rounded-xl border border-line/65 bg-bg p-1 md:hidden"
      >
        {(
          [
            ['blue', t('common.blueTeam')],
            ['red', t('common.redTeam')],
            ['both', t('match.teams.tabBoth')],
          ] as const
        ).map(([tab, label]) => {
          const active = mobileTeamTab === tab
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTeamTabOverride({ status: tabScopeKey, tab })}
              className={cn(
                'min-h-9 cursor-pointer rounded-lg px-2 text-xs font-medium transition-colors',
                active
                  ? tab === 'blue'
                    ? 'bg-panel-2 font-semibold text-hydro ring-1 ring-hydro/40'
                    : tab === 'red'
                      ? 'bg-panel-2 font-semibold text-danger ring-1 ring-danger/40'
                      : 'bg-panel-2 font-semibold text-gold-strong ring-1 ring-gold/40'
                  : 'text-muted hover:text-text',
              )}
            >
              {label}
            </button>
          )
        })}
      </div>

      {/* Đội hình 2 bên (Half 1 & Half 2, mỗi team 4 nhân vật) */}
      <div
        className={cn(
          'order-3 grid lg:gap-4 xl:order-1',
          mobileTeamTab === 'both'
            ? 'grid-cols-2 gap-1.5 sm:gap-3 md:grid-cols-2'
            : 'grid-cols-1 gap-3 md:grid-cols-2',
        )}
      >
        {renderSideTeams('blue')}
        {renderSideTeams('red')}
      </div>

      {showRosters && (
        <div className="order-4">
          <DualRosterGrid state={state} mode="readonly" />
        </div>
      )}
    </div>
  )
}
