import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { toast } from '@/components/ui/toast'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { errorMessage, useAuthStore } from '@/features/auth/authStore'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { NotificationItem } from '@/services'
import { useNotificationStore } from './notificationStore'

interface NotificationsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function NotificationsDialog({ open, onOpenChange }: NotificationsDialogProps) {
  const { t, locale } = useT()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const items = useNotificationStore((s) => s.items)
  const unreadCount = useNotificationStore((s) => s.unreadCount)
  const respond = useNotificationStore((s) => s.respond)
  const openNewCharsNotice = useNotificationStore((s) => s.openNewCharsNotice)
  const markAllRead = useNotificationStore((s) => s.markAllRead)
  const [busyId, setBusyId] = useState<string | null>(null)

  const handleRespond = async (
    item: NotificationItem,
    action: 'accept' | 'decline' | 'add' | 'dismiss',
  ) => {
    setBusyId(item.id)
    try {
      await respond(item.id, action)
      if (action === 'accept' && item.matchCode) {
        onOpenChange(false)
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

  const isGuestOrAnon = !user || user.isGuest

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('notifications.title')}
      className="max-w-md"
    >
      {isGuestOrAnon ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <p className="text-xs text-muted">{t('notifications.empty')}</p>
          {!user && (
            <Link
              to="/login"
              onClick={() => onOpenChange(false)}
              className="border-b border-gold/60 text-xs font-semibold text-gold-strong transition hover:border-gold-strong"
            >
              {t('nav.login')}
            </Link>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {unreadCount > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="cursor-pointer text-xs font-semibold text-gold hover:text-gold-strong hover:underline"
              >
                {t('notifications.markAllRead')}
              </button>
            </div>
          )}

          <div className="max-h-96 divide-y divide-line/50 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-2 py-8 text-center text-xs text-muted">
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
                        'flex flex-col gap-2 py-3 transition',
                        !item.isRead && 'bg-gold/[0.05] px-2 -mx-2 rounded-lg',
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
                              onOpenChange(false)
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
                      'flex flex-col gap-2 py-3 transition',
                      !item.isRead && 'bg-gold/[0.05] px-2 -mx-2 rounded-lg',
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <Link
                        to={`/players/${item.sender.uid}`}
                        onClick={() => onOpenChange(false)}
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
                            onClick={() => onOpenChange(false)}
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
    </Dialog>
  )
}
