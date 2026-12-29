import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonStyles'
import { Segmented } from '@/components/ui/Segmented'
import { FullPageSpinner } from '@/components/ui/Spinner'
import { toast } from '@/components/ui/toast'
import { getEffective3v3Timers, type RuleSet } from '@/domain/ruleset'
import { errorMessage, useAuthStore } from '@/features/auth/authStore'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { matchService, rulesetService, type MatchFormat, type MatchSummary } from '@/services'

export function LobbyPage() {
  const { t } = useT()
  const user = useAuthStore((s) => s.user)
  const navigate = useNavigate()

  const [rulesets, setRulesets] = useState<RuleSet[]>([])
  const [selectedRuleId, setSelectedRuleId] = useState('')
  const [matchFormat, setMatchFormat] = useState<MatchFormat>('bo1')
  const [joinCode, setJoinCode] = useState('')
  const [myMatches, setMyMatches] = useState<MatchSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let mounted = true
    const loadData = async () => {
      try {
        const list = await rulesetService.list(true)
        if (!mounted) return
        setRulesets(list)
        const def = list.find((r) => r.isDefault) ?? list[0]
        if (def) setSelectedRuleId(def.id)

        if (user && !user.isGuest) {
          const matches = await matchService.listMyMatches()
          if (mounted) setMyMatches(matches)
        }
      } catch (err) {
        if (mounted) toast.error(errorMessage(err))
      } finally {
        if (mounted) setLoading(false)
      }
    }
    void loadData()
    return () => {
      mounted = false
    }
  }, [user])

  if (loading) return <FullPageSpinner label={t('lobby.loading')} />

  const canCreate = !!user && !user.isGuest

  const handleCreate = async () => {
    if (!selectedRuleId) return
    setCreating(true)
    try {
      const match = await matchService.create(selectedRuleId, matchFormat)
      navigate(`/match/${match.code}`)
    } catch (err) {
      toast.error(errorMessage(err))
      setCreating(false)
    }
  }

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = joinCode.trim().toUpperCase()
    if (!clean) {
      toast.error(t('lobby.enterCodeError'))
      return
    }
    navigate(`/match/${clean}`)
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
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold text-gold-strong">{t('lobby.title')}</h1>
        <p className="text-sm text-muted">{t('lobby.subtitle')}</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Tạo trận mới */}
        <section className="panel flex flex-col justify-between gap-4 border-gold/30 p-5">
          <div>
            <h2 className="text-lg font-bold text-text">{t('lobby.createTitle')}</h2>
            {!canCreate ? (
              <div className="mt-3 rounded-lg border border-gold/30 bg-gold/5 p-4 text-sm">
                <p className="text-text/90">
                  {t('lobby.guestNoticePrefix')}{' '}
                  <strong>{t('lobby.guestNoticeRoles')}</strong>{' '}
                  {t('lobby.guestNoticeSuffix')}
                </p>
                <div className="mt-3 flex gap-2">
                  <Link to="/login?redirect=/lobby" className={buttonClass('primary', 'sm')}>
                    {t('lobby.loginNow')}
                  </Link>
                  <Link to="/register?redirect=/lobby" className={buttonClass('secondary', 'sm')}>
                    {t('lobby.registerUid')}
                  </Link>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-3">
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-medium text-muted">{t('lobby.formatLabel')}</span>
                  <Segmented<MatchFormat>
                    label={t('lobby.formatLabel')}
                    value={matchFormat}
                    onChange={setMatchFormat}
                    options={[
                      { value: 'bo1', label: t('lobby.formatBo1') },
                      { value: 'bo3', label: t('lobby.formatBo3') },
                      { value: '3v3', label: t('lobby.format3v3') },
                    ]}
                  />
                  {matchFormat === 'bo3' && (
                    <p className="rounded-lg border border-gold/30 bg-gold/5 px-3 py-2 text-xs text-muted">
                      <strong className="text-gold-strong">{t('lobby.bo3DescLead')}</strong>{' '}
                      {t('lobby.bo3DescBody')}
                    </p>
                  )}
                  {matchFormat === '3v3' && (() => {
                    const selRs = rulesets.find((r) => r.id === selectedRuleId) ?? null
                    const t3 = selRs ? getEffective3v3Timers(selRs.config) : null
                    const fmtClock = (sec: number) =>
                      sec > 0 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : '∞'
                    return (
                      <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-muted">
                        <div className="mb-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
                            BETA
                          </span>
                          <strong className="text-gold-strong">{t('lobby.desc3v3Lead')}</strong>
                        </div>
                        <p>{t('lobby.desc3v3Body')}</p>
                        {t3 && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-amber-400/25 pt-2 font-mono text-[11px] text-text">
                            <span className="rounded bg-bg/60 px-2 py-0.5">
                              {t('lobby.timer3v3Ban', { time: fmtClock(t3.banSeconds) })}
                            </span>
                            <span className="rounded bg-bg/60 px-2 py-0.5">
                              {t('lobby.timer3v3Pick', { time: fmtClock(t3.pickSeconds) })}
                            </span>
                            <span className="rounded bg-bg/60 px-2 py-0.5 text-gold-strong">
                              {t('lobby.timer3v3Reserve', {
                                time: t3.useReserveTime ? fmtClock(t3.reserveTimeSeconds) : t('rules.stat.notUsed'),
                              })}
                            </span>
                            <span className="rounded bg-bg/60 px-2 py-0.5 text-hydro">
                              {t('lobby.timer3v3Weapon', { time: fmtClock(t3.weaponPhaseSeconds) })}
                            </span>
                          </div>
                        )}
                      </div>
                    )
                  })()}
                </div>

                <label className="text-sm font-medium text-muted">{t('lobby.selectRuleset')}</label>
                <div className="flex flex-col gap-2">
                  {rulesets.map((rs) => (
                    <button
                      key={rs.id}
                      type="button"
                      onClick={() => setSelectedRuleId(rs.id)}
                      className={cn(
                        'cursor-pointer rounded-xl border p-3 text-left transition',
                        rs.id === selectedRuleId
                          ? 'border-gold bg-gold/10'
                          : 'border-line bg-bg/40 hover:border-gold/40',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-text">{rs.name}</span>
                        {rs.isDefault && (
                          <span className="rounded bg-gold/20 px-2 py-0.5 text-[10px] font-bold text-gold-strong">
                            {t('lobby.defaultBadge')}
                          </span>
                        )}
                      </div>
                      {rs.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-muted">{rs.description}</p>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {canCreate && (
            <Button
              variant="primary"
              size="lg"
              loading={creating}
              disabled={!selectedRuleId}
              onClick={handleCreate}
            >
              {t('lobby.createButton')}
            </Button>
          )}
        </section>

        {/* Nhập mã phòng */}
        <section className="panel flex flex-col justify-between gap-4 p-5">
          <div>
            <h2 className="text-lg font-bold text-text">{t('lobby.joinTitle')}</h2>
            <p className="mt-1 text-sm text-muted">{t('lobby.joinDesc')}</p>
            <form onSubmit={handleJoin} className="mt-4 flex gap-2">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder={t('lobby.joinPlaceholder')}
                maxLength={8}
                className="h-11 flex-1 rounded-lg border border-line bg-bg/60 px-3 font-mono text-base uppercase tracking-widest text-text focus:border-gold focus:outline-none"
              />
              <Button type="submit" variant="secondary" size="lg">
                {t('lobby.joinButton')}
              </Button>
            </form>
          </div>

          <div className="rounded-lg border border-line/70 bg-bg/40 p-3.5 text-xs text-muted">
            <strong className="text-text">{t('lobby.noteLead')}</strong>{' '}
            {t('lobby.noteBeforeLink')}{' '}
            <Link to="/profile" className="text-gold-strong underline">
              {t('lobby.noteLink')}
            </Link>{' '}
            {t('lobby.noteAfterLink')}
          </div>
        </section>
      </div>

      {/* Lịch sử trận đấu của tôi */}
      {canCreate && (
        <section className="panel p-5">
          <h2 className="mb-3 text-base font-bold text-text">{t('lobby.recentTitle')}</h2>
          {myMatches.length === 0 ? (
            <p className="text-sm text-muted">{t('lobby.recentEmpty')}</p>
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
                  {myMatches.map((m) => (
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
      )}
    </div>
  )
}
