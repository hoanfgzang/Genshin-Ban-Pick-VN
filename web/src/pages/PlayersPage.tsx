import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { buttonClass } from '@/components/ui/buttonStyles'
import { Spinner } from '@/components/ui/Spinner'
import { toast } from '@/components/ui/toast'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { errorMessage } from '@/features/auth/authStore'
import { useT } from '@/i18n'
import { userService, type PublicUserCard } from '@/services'

export function PlayersPage() {
  const { t } = useT()
  const [query, setQuery] = useState('')
  const [players, setPlayers] = useState<PublicUserCard[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    const timer = window.setTimeout(async () => {
      setLoading(true)
      try {
        const list = await userService.search(query, 36)
        if (mounted) setPlayers(list)
      } catch (err) {
        if (mounted) toast.error(errorMessage(err))
      } finally {
        if (mounted) setLoading(false)
      }
    }, 200)
    return () => {
      mounted = false
      window.clearTimeout(timer)
    }
  }, [query])

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold text-gold-strong">{t('players.title')}</h1>
          <p className="text-sm text-muted">{t('players.subtitle')}</p>
        </div>
        <div className="w-full sm:w-80">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('players.searchPlaceholder')}
            aria-label={t('players.searchPlaceholder')}
            className="h-10 w-full rounded-lg border border-line bg-panel px-3.5 text-sm text-text placeholder:text-muted/60 focus:border-gold focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <div className="panel flex justify-center py-14">
          <Spinner />
        </div>
      ) : players.length === 0 ? (
        <div className="panel py-12 text-center text-sm text-muted">{t('players.empty')}</div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {players.map((p) => (
            <Link
              key={p.id}
              to={`/players/${p.uid}`}
              className="panel flex items-center justify-between gap-3 p-4 transition hover:-translate-y-0.5 hover:border-gold/50"
            >
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar
                  displayName={p.displayName}
                  avatarUrl={p.avatarUrl}
                  isOnline={p.isOnline}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-base font-bold text-text">{p.displayName}</span>
                    {p.role === 'admin' && (
                      <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-bold text-gold-strong">
                        {t('userMenu.admin')}
                      </span>
                    )}
                    {p.isOnline && (
                      <span className="rounded bg-success/15 px-1.5 py-0.5 text-[10px] font-bold text-success">
                        {t('players.online')}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">UID {p.uid}</div>
                  <div className="mt-1 text-xs font-medium text-gold-strong">
                    {p.ownedCount !== null
                      ? t('players.ownedChars', { count: p.ownedCount })
                      : t('players.hiddenRosterBadge')}
                  </div>
                </div>
              </div>
              <span className={buttonClass('ghost', 'sm', 'shrink-0 text-xs')}>
                {t('players.viewProfile')}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
