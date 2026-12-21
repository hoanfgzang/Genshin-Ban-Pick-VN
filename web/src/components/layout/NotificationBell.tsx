import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { errorMessage, useAuthStore } from '@/features/auth/authStore'
import { useNotificationStore } from '@/features/notifications/notificationStore'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { NotificationItem } from '@/services'

export function NotificationBell() {
  const { t, locale } = useT()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const items = useNotificationStore((s) => s.items)
  const unreadCount = useNotificationStore((s) => s.unreadCount)
  const respond = useNotificationStore((s) => s.respond)
  const openNewCharsNotice = useNotificationStore((s) => s.openNewCharsNotice)
  const markAllRead = useNotificationStore((s) => s.markAllRead)

  const [open, setOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (!user || user.isGuest) return null

  const handleRespond = async (
    item: NotificationItem,
    action: 'accept' | 'decline' | 'add' | 'dismiss',
  ) => {
    setBusyId(item.id)
    try {
      await respond(item.id, action)
      if (action === 'accept' && item.matchCode) {
        setOpen(false)
        navigate(`/match/${item.matchCode}`)
      }
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  const handleMarkAllRead = async () => {
    try {
      await markAllRead()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t('notifications.bellAria')}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-line bg-panel-2/90 text-text transition hover:border-gold/60 hover:text-gold-strong"
      >
        <BellIcon />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-extrabold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('notifications.title')}
          className="absolute right-0 z-50 mt-1.5 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-line bg-panel shadow-2xl shadow-black/60"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line/70 px-3.5 py-2.5">
            <span className="text-sm font-bold text-gold-strong">{t('notifications.title')}</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="cursor-pointer text-xs font-semibold text-gold hover:text-gold-strong hover:underline"
              >
                {t('notifications.markAllRead')}
              </button>
            )}
          </div>

          <div className="max-h-96 divide-y divide-line/50 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-muted">
                {t('notifications.empty')}
              </p>
            ) : (
              items.map((item) => {
                if (item.kind === 'new_characters') {
                  const chars = item.characters ?? []
                  const charNames = chars
                    .map((c) => {
                      if (locale === 'vi' && c.names?.vi) return c.names.vi
                      if (locale === 'ko' && c.names?.ko) return c.names.ko
                      if (locale === 'en' && c.names?.en) return c.names.en
                      return c.name
                    })
                    .join(', ')
                  const canActNew = item.status === 'pending' && chars.length > 0

                  return (
                    <div
                      key={item.id}
                      className={cn(
                        'flex flex-col gap-2 px-3.5 py-3 transition',
                        !item.isRead && 'bg-gold/5',
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold/15 text-xs font-extrabold text-gold-strong">
                          ★
                        </div>
                        <div className="min-w-0 flex-1 text-xs leading-snug">
                          <p className="font-semibold text-gold-strong">
                            {t('notifications.newChars.popupTitle')}
                          </p>
                          <p className="mt-0.5 text-text">
                            {t('notifications.newChars.message', { names: charNames || '—' })}
                          </p>
                        </div>
                      </div>

                      {canActNew ? (
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyId === item.id}
                            onClick={() => handleRespond(item, 'dismiss')}
                            className="h-7 px-2.5 text-xs"
                          >
                            {t('notifications.newChars.skipBtn')}
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => {
                              setOpen(false)
                              openNewCharsNotice(item)
                            }}
                            className="h-7 px-2.5 text-xs"
                          >
                            {t('notifications.newChars.addToInventoryBtn')}
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between text-[11px] text-muted">
                          <span>
                            {item.status === 'added'
                              ? t('notifications.newChars.statusAdded')
                              : t('notifications.newChars.statusDismissed')}
                          </span>
                        </div>
                      )}
                    </div>
                  )
                }

                const roomOpen = item.matchStatus === null || item.matchStatus === 'lobby'
                const canAct = item.status === 'pending' && roomOpen && Boolean(item.matchCode)

                return (
                  <div
                    key={item.id}
                    className={cn(
                      'flex flex-col gap-2 px-3.5 py-3 transition',
                      !item.isRead && 'bg-gold/5',
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <Link
                        to={`/players/${item.sender.uid}`}
                        onClick={() => setOpen(false)}
                        className="shrink-0"
                      >
                        <UserAvatar
                          displayName={item.sender.displayName}
                          avatarUrl={item.sender.avatarUrl}
                          size="md"
                        />
                      </Link>
                      <div className="min-w-0 flex-1 text-xs leading-snug">
                        <p className="font-medium text-text">
                          {t('notifications.inviteMessage', {
                            name: item.sender.displayName,
                            code: item.matchCode ?? '—',
                          })}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                          {item.matchFormat && (
                            <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold text-gold-strong uppercase">
                              {item.matchFormat}
                            </span>
                          )}
                          {item.rulesetName && (
                            <span className="truncate">{item.rulesetName}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {canAct ? (
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busyId === item.id}
                          onClick={() => handleRespond(item, 'decline')}
                          className="h-7 px-2.5 text-xs"
                        >
                          {t('notifications.declineBtn')}
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          loading={busyId === item.id}
                          onClick={() => handleRespond(item, 'accept')}
                          className="h-7 px-2.5 text-xs"
                        >
                          {t('notifications.acceptBtn')}
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between text-[11px] text-muted">
                        <span>
                          {item.status === 'accepted'
                            ? t('notifications.statusAccepted')
                            : item.status === 'declined'
                              ? t('notifications.statusDeclined')
                              : t('notifications.roomEnded')}
                        </span>
                        {item.matchCode && (
                          <Link
                            to={`/match/${item.matchCode}`}
                            onClick={() => setOpen(false)}
                            className="font-semibold text-gold-strong hover:underline"
                          >
                            {t('lobby.openRoom')}
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function BellIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4 text-gold"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  )
}
