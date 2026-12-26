import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Segmented } from '@/components/ui/Segmented'
import { Spinner } from '@/components/ui/Spinner'
import { toast } from '@/components/ui/toast'
import { UserAvatar } from '@/components/ui/UserAvatar'
import type { RuleSet } from '@/domain/ruleset'
import { errorMessage, useAuthStore } from '@/features/auth/authStore'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import {
  matchService,
  notificationService,
  rulesetService,
  userService,
  type MatchFormat,
  type MatchSummary,
  type PublicUserCard,
} from '@/services'

interface TargetPlayerBrief {
  uid: string
  displayName: string
  avatarUrl?: string | null
}

interface InvitePlayerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Chế độ 1: mời người chơi vào một phòng chờ cụ thể đang mở. */
  matchCode?: string
  /** Danh sách userId đã ở trong phòng để ẩn/khóa nút mời. */
  excludeUserIds?: string[]
  /** Chế độ 2: mời một người chơi cụ thể từ trang hồ sơ của họ. */
  targetPlayer?: TargetPlayerBrief
}

export function InvitePlayerDialog({
  open,
  onOpenChange,
  matchCode,
  excludeUserIds = [],
  targetPlayer,
}: InvitePlayerDialogProps) {
  const { t } = useT()
  const navigate = useNavigate()
  const currentUser = useAuthStore((s) => s.user)

  // State cho chế độ 1 (đã có matchCode, tìm người chơi)
  const [query, setQuery] = useState('')
  const [players, setPlayers] = useState<PublicUserCard[]>([])
  const [searching, setSearching] = useState(false)
  const [sendingUid, setSendingUid] = useState<string | null>(null)
  const [invitedUids, setInvitedUids] = useState<Record<string, boolean>>({})

  // State cho chế độ 2 (đã có targetPlayer, chọn phòng hoặc tạo phòng mới)
  const [openLobbies, setOpenLobbies] = useState<MatchSummary[]>([])
  const [rulesets, setRulesets] = useState<RuleSet[]>([])
  const [selectedRuleId, setSelectedRuleId] = useState('')
  const [format, setFormat] = useState<MatchFormat>('bo1')
  const [loadingSetup, setLoadingSetup] = useState(false)
  const [submittingTarget, setSubmittingTarget] = useState(false)

  useEffect(() => {
    if (!open || !matchCode || targetPlayer) return
    let mounted = true
    const timer = window.setTimeout(async () => {
      setSearching(true)
      try {
        const list = await userService.search(query, 20)
        if (mounted) setPlayers(list)
      } catch (err) {
        if (mounted) toast.error(errorMessage(err))
      } finally {
        if (mounted) setSearching(false)
      }
    }, 220)
    return () => {
      mounted = false
      window.clearTimeout(timer)
    }
  }, [open, matchCode, targetPlayer, query])

  useEffect(() => {
    if (!open || !targetPlayer) return
    let mounted = true
    const loadSetup = async () => {
      setLoadingSetup(true)
      try {
        const [rsList, myMatches] = await Promise.all([
          rulesetService.list(true),
          matchService.listMyMatches(),
        ])
        if (!mounted) return
        setRulesets(rsList)
        const def = rsList.find((r) => r.isDefault) ?? rsList[0]
        if (def) setSelectedRuleId(def.id)
        const lobbies = myMatches.filter((m) => {
          if (m.status !== 'lobby') return false
          if (m.format === '3v3') {
            const totalSeated = (m.bluePlayers?.length ?? 0) + (m.redPlayers?.length ?? 0)
            return totalSeated < 6
          }
          return !(m.bluePlayer && m.redPlayer)
        })
        setOpenLobbies(lobbies)
      } catch (err) {
        if (mounted) toast.error(errorMessage(err))
      } finally {
        if (mounted) setLoadingSetup(false)
      }
    }
    void loadSetup()
    return () => {
      mounted = false
    }
  }, [open, targetPlayer])

  if (!currentUser || currentUser.isGuest) return null

  const handleInviteFromRoom = async (p: PublicUserCard) => {
    if (!matchCode) return
    setSendingUid(p.uid)
    try {
      await notificationService.sendMatchInvite(matchCode, p.uid)
      setInvitedUids((prev) => ({ ...prev, [p.uid]: true }))
      toast.success(t('invite.sentToast', { code: matchCode, name: p.displayName }))
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSendingUid(null)
    }
  }

  const handleInviteToExistingRoom = async (roomCode: string) => {
    if (!targetPlayer) return
    setSubmittingTarget(true)
    try {
      await notificationService.sendMatchInvite(roomCode, targetPlayer.uid)
      toast.success(t('invite.sentToast', { code: roomCode, name: targetPlayer.displayName }))
      onOpenChange(false)
      navigate(`/match/${roomCode}`)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSubmittingTarget(false)
    }
  }

  const handleCreateAndInvite = async () => {
    if (!targetPlayer || !selectedRuleId) return
    setSubmittingTarget(true)
    try {
      const created = await matchService.create(selectedRuleId, format)
      await notificationService.sendMatchInvite(created.code, targetPlayer.uid)
      toast.success(
        t('invite.sentToast', { code: created.code, name: targetPlayer.displayName }),
      )
      onOpenChange(false)
      navigate(`/match/${created.code}`)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSubmittingTarget(false)
    }
  }

  if (targetPlayer) {
    return (
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={t('invite.dialogTitleTarget', { name: targetPlayer.displayName })}
        description={t('invite.dialogDescTarget')}
        className="max-w-lg"
      >
        {loadingSetup ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {openLobbies.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold tracking-wide text-gold uppercase">
                  {t('invite.existingLobbyRooms')}
                </span>
                <div className="flex flex-col gap-2">
                  {openLobbies.slice(0, 3).map((room) => (
                    <div
                      key={room.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg/50 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-extrabold text-gold-strong">
                            {room.code}
                          </span>
                          <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold text-gold-strong uppercase">
                            {room.format === '3v3' ? '3v3 BETA' : (room.format ?? 'bo1')}
                          </span>
                        </div>
                        <div className="truncate text-xs text-muted">{room.rulesetName}</div>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={submittingTarget}
                        onClick={() => handleInviteToExistingRoom(room.code)}
                      >
                        {t('invite.inviteToThisRoom')}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-3 rounded-xl border border-gold/30 bg-bg/40 p-3.5">
              <span className="text-xs font-bold tracking-wide text-gold uppercase">
                {t('invite.orCreateNewRoom')}
              </span>
              <Segmented<MatchFormat>
                label={t('lobby.formatLabel')}
                value={format}
                onChange={setFormat}
                options={[
                  { value: 'bo1', label: t('lobby.formatBo1') },
                  { value: 'bo3', label: t('lobby.formatBo3') },
                  { value: '3v3', label: t('lobby.format3v3') },
                ]}
              />
              <div className="flex max-h-44 flex-col gap-1.5 overflow-y-auto">
                {rulesets.map((rs) => (
                  <button
                    key={rs.id}
                    type="button"
                    onClick={() => setSelectedRuleId(rs.id)}
                    className={cn(
                      'cursor-pointer rounded-lg border px-3 py-2 text-left text-xs transition',
                      rs.id === selectedRuleId
                        ? 'border-gold bg-gold/10 font-bold text-text'
                        : 'border-line bg-bg/50 text-muted hover:text-text',
                    )}
                  >
                    {rs.name}
                  </button>
                ))}
              </div>
              <Button
                variant="primary"
                loading={submittingTarget}
                disabled={!selectedRuleId}
                onClick={handleCreateAndInvite}
              >
                {t('invite.createAndInviteBtn')}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    )
  }

  const excludedSet = new Set([currentUser.id, ...excludeUserIds])
  const visiblePlayers = players.filter((p) => !excludedSet.has(p.id))

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('invite.dialogTitleRoom', { code: matchCode ?? '' })}
      description={t('invite.dialogDescRoom')}
      className="max-w-lg"
    >
      <div className="flex flex-col gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('players.searchPlaceholder')}
          aria-label={t('players.searchPlaceholder')}
          className="h-10 w-full rounded-lg border border-line bg-bg/60 px-3 text-sm text-text placeholder:text-muted/60 focus:border-gold focus:outline-none"
        />

        <div className="flex max-h-80 flex-col divide-y divide-line/50 overflow-y-auto rounded-xl border border-line bg-bg/40">
          {searching ? (
            <div className="flex justify-center py-8">
              <Spinner />
            </div>
          ) : visiblePlayers.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">{t('players.empty')}</p>
          ) : (
            visiblePlayers.map((p) => {
              const invited = Boolean(invitedUids[p.uid])
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar
                      displayName={p.displayName}
                      avatarUrl={p.avatarUrl}
                      isOnline={p.isOnline}
                      size="md"
                    />
                    <div className="min-w-0 leading-tight">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-text">
                          {p.displayName}
                        </span>
                        {p.isOnline && (
                          <span className="rounded bg-success/15 px-1.5 py-0.5 text-[10px] font-bold text-success">
                            {t('players.online')}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted">
                        UID {p.uid} ·{' '}
                        {p.ownedCount !== null
                          ? t('players.ownedChars', { count: p.ownedCount })
                          : t('players.hiddenRosterBadge')}
                      </div>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={invited ? 'secondary' : 'primary'}
                    loading={sendingUid === p.uid}
                    disabled={invited}
                    onClick={() => handleInviteFromRoom(p)}
                  >
                    {invited ? t('invite.sentBtn') : t('invite.sendBtn')}
                  </Button>
                </div>
              )
            })
          )}
        </div>
      </div>
    </Dialog>
  )
}
