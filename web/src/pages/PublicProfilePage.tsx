import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonStyles'
import { FullPageSpinner } from '@/components/ui/Spinner'
import { toast } from '@/components/ui/toast'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { CHARACTERS, EFFECTIVE_CHARACTER_COUNT } from '@/domain/characters'
import { emptyInventory } from '@/domain/inventory'
import { errorMessage, useAuthStore } from '@/features/auth/authStore'
import { CostCheckerDialog } from '@/features/cost/CostCheckerDialog'
import { CharacterGrid } from '@/features/inventory/CharacterGrid'
import { InventoryFilters } from '@/features/inventory/InventoryFilters'
import { useFilteredCharacters } from '@/features/inventory/useFilteredCharacters'
import { InvitePlayerDialog } from '@/features/notifications/InvitePlayerDialog'
import { useT } from '@/i18n'
import { ServiceError, userService, type MatchSummary, type PublicUserProfile } from '@/services'

export function PublicProfilePage() {
  const { locale, t } = useT()
  const { uid } = useParams<{ uid: string }>()
  const currentUser = useAuthStore((s) => s.user)

  const [profile, setProfile] = useState<PublicUserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [costCheckOpen, setCostCheckOpen] = useState(false)

  useEffect(() => {
    if (!uid) return
    let mounted = true
    const loadProfile = async () => {
      setLoading(true)
      setNotFound(false)
      try {
        const data = await userService.getPublicProfile(uid)
        if (mounted) setProfile(data)
      } catch (err) {
        if (!mounted) return
        if (err instanceof ServiceError && err.code === 'USER_NOT_FOUND') {
          setNotFound(true)
        } else {
          toast.error(errorMessage(err))
          setNotFound(true)
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    void loadProfile()
    return () => {
      mounted = false
    }
  }, [uid])

  const effectiveInventory = profile?.inventory ?? emptyInventory()
  const { filter, setFilter, resetFilter, characters, isFiltered } =
    useFilteredCharacters(effectiveInventory)

  if (loading) return <FullPageSpinner label={t('common.loading')} />

  if (notFound || !profile) {
    return (
      <div className="panel mx-auto max-w-md p-8 text-center">
        <h1 className="text-xl font-bold text-danger">{t('players.notFoundTitle')}</h1>
        <p className="mt-2 text-sm text-muted">
          {t('players.notFoundDesc', { uid: uid ?? '' })}
        </p>
        <Link to="/players" className={buttonClass('primary', 'md', 'mt-5')}>
          {t('players.backToList')}
        </Link>
      </div>
    )
  }

  const isOwner = Boolean(currentUser && !currentUser.isGuest && currentUser.id === profile.id)
  const canInvite = Boolean(currentUser && !currentUser.isGuest && !isOwner)

  const owned = profile.inventory ? Object.values(profile.inventory.characters) : []
  const bySlug = new Map(CHARACTERS.map((c) => [c.slug, c]))
  const five = owned.filter((o) => bySlug.get(o.slug)?.rarity === 5).length
  const totalC = owned.reduce((s, o) => s + o.constellation, 0)
  const lv = (n: number) => owned.filter((o) => o.level === n).length
  const pct = EFFECTIVE_CHARACTER_COUNT
    ? Math.min(100, Math.round((owned.length / EFFECTIVE_CHARACTER_COUNT) * 100))
    : 0

  const stats = [
    { label: '5★', value: five },
    { label: '4★', value: owned.length - five },
    { label: t('inventory.statTotalC'), value: totalC },
    { label: 'Lv 90', value: lv(90) },
    { label: 'Lv 95', value: lv(95) },
    { label: 'Lv 100', value: lv(100) },
  ]

  const joinedLabel = new Date(profile.createdAt).toLocaleDateString(
    locale === 'ko' ? 'ko-KR' : locale === 'en' ? 'en-US' : 'vi-VN',
  )

  const copyUid = async () => {
    try {
      await navigator.clipboard.writeText(profile.uid)
      toast.success(t('players.copyUidSuccess', { uid: profile.uid }))
    } catch {
      toast.info(`UID ${profile.uid}`)
    }
  }

  const statusText = (m: MatchSummary): string => {
    if (m.status === 'finished') {
      if (m.winnerSide === 'blue') return t('lobby.blueWon')
      if (m.winnerSide === 'red') return t('lobby.redWon')
      return t('lobby.draw')
    }
    if (m.status === 'between_games') {
      return t('lobby.betweenGamesStatus', {
        current: m.currentGame ?? 1,
        max: m.maxGames ?? 3,
      })
    }
    const statusKey = `match.status.${m.status}` as const
    if (
      m.status === 'lobby' ||
      m.status === 'drafting' ||
      m.status === 'weapon_phase' ||
      m.status === 'scoring'
    ) {
      return t(statusKey)
    }
    return m.status
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header hồ sơ người chơi */}
      <section className="panel flex flex-col gap-5 p-5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <UserAvatar
            displayName={profile.displayName}
            avatarUrl={profile.avatarUrl}
            isOnline={profile.isOnline}
            size="xl"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-extrabold text-text">{profile.displayName}</h1>
              {profile.role === 'admin' && (
                <span className="rounded bg-gold/20 px-2 py-0.5 text-xs font-bold text-gold-strong">
                  {t('userMenu.admin')}
                </span>
              )}
              {profile.isOnline && (
                <span className="rounded bg-success/15 px-2 py-0.5 text-xs font-bold text-success">
                  {t('players.online')}
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
              <button
                type="button"
                onClick={copyUid}
                className="cursor-pointer font-mono text-text hover:text-gold-strong"
                title={t('common.copy')}
              >
                UID: {profile.uid}
              </button>
              <span>·</span>
              <span>{t('players.joinedAt', { date: joinedLabel })}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOwner && (
            <Link to="/profile" className={buttonClass('primary', 'md')}>
              {t('players.editMyRosterBtn')}
            </Link>
          )}
          {profile.inventory && (
            <Button variant="secondary" size="md" onClick={() => setCostCheckOpen(true)}>
              {t('cost.button')}
            </Button>
          )}
          {canInvite && (
            <Button variant="primary" size="md" onClick={() => setInviteOpen(true)}>
              {t('players.inviteToMatchBtn')}
            </Button>
          )}
          <Link to="/players" className={buttonClass('secondary', 'md')}>
            {t('players.backToList')}
          </Link>
        </div>
      </section>

      {/* Kho nhân vật công khai / ẩn */}
      {profile.inventory ? (
        <>
          {!profile.isInventoryPublic && isOwner && (
            <div className="panel border-gold/30 bg-gold/5 px-4 py-3 text-xs text-gold-strong sm:text-sm">
              {t('players.ownerPreviewBanner')}
            </div>
          )}

          <section className="panel flex flex-col gap-4 p-5 md:flex-row md:items-center">
            <div className="flex-1">
              <div className="mb-1.5 flex items-baseline justify-between text-sm">
                <span className="font-bold text-text">{t('players.rosterSectionTitle')}</span>
                <span>
                  <strong className="text-lg text-gold-strong">{owned.length}</strong>
                  <span className="text-muted"> / {EFFECTIVE_CHARACTER_COUNT}</span>
                </span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-bg"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-gold to-gold-strong transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6 md:w-auto">
              {stats.map((s) => (
                <div key={s.label} className="rounded-lg bg-bg/50 px-2.5 py-2 text-center">
                  <dt className="text-[11px] leading-tight text-muted">{s.label}</dt>
                  <dd className="text-lg font-bold">{s.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="panel p-4">
            <InventoryFilters filter={filter} onChange={setFilter} />
          </section>

          <CharacterGrid
            characters={characters}
            inventory={profile.inventory}
            mode="readonly"
            onResetFilter={isFiltered ? resetFilter : undefined}
          />
        </>
      ) : (
        <section className="panel flex flex-col items-center justify-center gap-2 py-12 text-center">
          <h2 className="text-base font-bold text-text">{t('players.rosterHiddenTitle')}</h2>
          <p className="max-w-md text-sm text-muted">{t('players.rosterHiddenDesc')}</p>
        </section>
      )}

      {/* Trận đấu gần đây */}
      <section className="panel p-5">
        <h2 className="mb-3 text-base font-bold text-text">{t('players.recentMatchesTitle')}</h2>
        {profile.recentMatches.length === 0 ? (
          <p className="text-sm text-muted">{t('players.recentMatchesEmpty')}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-left text-sm">
              <thead className="bg-panel-2 text-xs text-muted">
                <tr>
                  <th className="px-3 py-2">{t('lobby.colCode')}</th>
                  <th className="px-3 py-2">{t('lobby.colRuleset')}</th>
                  <th className="px-3 py-2">{t('lobby.colBlue')}</th>
                  <th className="px-3 py-2">{t('lobby.colRed')}</th>
                  <th className="px-3 py-2">{t('lobby.colStatus')}</th>
                  <th className="px-3 py-2 text-right">{t('lobby.colAction')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {profile.recentMatches.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2 font-mono font-bold text-gold-strong">{m.code}</td>
                    <td className="px-3 py-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{m.rulesetName}</span>
                        {m.format === 'bo3' && (
                          <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-bold text-gold-strong">
                            BO3
                          </span>
                        )}
                        {m.format === '3v3' && (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                            3v3 · BETA
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs text-hydro">
                      {m.bluePlayer ? (
                        <Link to={`/players/${m.bluePlayer.uid}`} className="hover:underline">
                          {m.bluePlayer.displayName}
                        </Link>
                      ) : (
                        '—'
                      )}
                      {m.format === '3v3' && (m.bluePlayers?.length ?? 0) > 1
                        ? ` (+${(m.bluePlayers?.length ?? 1) - 1})`
                        : ''}
                      {m.blueFinalScore !== null ? ` (${m.blueFinalScore}s)` : ''}
                    </td>
                    <td className="px-3 py-2 text-xs text-danger">
                      {m.redPlayer ? (
                        <Link to={`/players/${m.redPlayer.uid}`} className="hover:underline">
                          {m.redPlayer.displayName}
                        </Link>
                      ) : (
                        '—'
                      )}
                      {m.format === '3v3' && (m.redPlayers?.length ?? 0) > 1
                        ? ` (+${(m.redPlayers?.length ?? 1) - 1})`
                        : ''}
                      {m.redFinalScore !== null ? ` (${m.redFinalScore}s)` : ''}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {m.format === 'bo3' && (
                        <span className="mr-1.5 font-mono font-bold text-gold-strong">
                          {m.blueSeriesWins ?? 0}-{m.redSeriesWins ?? 0}
                        </span>
                      )}
                      {statusText(m)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Link to={`/match/${m.code}`} className={buttonClass('ghost', 'sm')}>
                        {t('lobby.openRoom')}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canInvite && (
        <InvitePlayerDialog
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          targetPlayer={{
            uid: profile.uid,
            displayName: profile.displayName,
            avatarUrl: profile.avatarUrl,
          }}
        />
      )}

      {profile.inventory && (
        <CostCheckerDialog
          mode="profile"
          open={costCheckOpen}
          onOpenChange={setCostCheckOpen}
          playerName={profile.displayName}
          ownedCharacters={Object.fromEntries(
            Object.entries(profile.inventory.characters).map(([slug, entry]) => [
              slug,
              { slug, constellation: entry.constellation, level: entry.level },
            ]),
          )}
        />
      )}
    </div>
  )
}
