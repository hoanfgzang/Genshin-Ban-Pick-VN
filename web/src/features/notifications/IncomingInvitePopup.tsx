import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { errorMessage } from '@/features/auth/authStore'
import { useT } from '@/i18n'
import { useNotificationStore } from './notificationStore'

export function IncomingInvitePopup() {
  const { t } = useT()
  const navigate = useNavigate()
  const invite = useNotificationStore((s) => s.activePopupInvite)
  const respond = useNotificationStore((s) => s.respond)
  const dismissPopup = useNotificationStore((s) => s.dismissPopup)
  const [busyAction, setBusyAction] = useState<'accept' | 'decline' | null>(null)

  useEffect(() => {
    if (!invite) return
    const timer = window.setTimeout(() => {
      dismissPopup()
    }, 20_000)
    return () => window.clearTimeout(timer)
  }, [invite, dismissPopup])

  if (!invite || !invite.matchCode) return null

  const handleAction = async (action: 'accept' | 'decline') => {
    const code = invite.matchCode
    setBusyAction(action)
    try {
      await respond(invite.id, action)
      dismissPopup()
      if (action === 'accept' && code) {
        navigate(`/match/${code}`)
      }
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <div
      role="alertdialog"
      aria-label={t('notifications.popupTitle')}
      className="panel fixed top-16 right-4 z-50 w-[min(23rem,calc(100vw-2rem))] border-gold bg-panel p-4 shadow-2xl shadow-black/70"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-extrabold tracking-wider text-gold-strong uppercase">
          {t('notifications.popupTitle')}
        </span>
        <button
          type="button"
          onClick={dismissPopup}
          aria-label={t('common.close')}
          className="-m-1 cursor-pointer p-1 text-xs text-muted hover:text-text"
        >
          ✕
        </button>
      </div>

      <div className="mt-2.5 flex items-center gap-3">
        <UserAvatar
          displayName={invite.sender.displayName}
          avatarUrl={invite.sender.avatarUrl}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-text">
            {t('notifications.inviteMessage', {
              name: invite.sender.displayName,
              code: invite.matchCode,
            })}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-bold text-gold-strong uppercase">
              {invite.matchFormat ?? 'bo1'}
            </span>
            {invite.rulesetName && <span className="truncate">{invite.rulesetName}</span>}
          </div>
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-end gap-2">
        <Button
          size="sm"
          variant="secondary"
          loading={busyAction === 'decline'}
          disabled={busyAction !== null}
          onClick={() => handleAction('decline')}
        >
          {t('notifications.declineBtn')}
        </Button>
        <Button
          size="sm"
          variant="primary"
          loading={busyAction === 'accept'}
          disabled={busyAction !== null}
          onClick={() => handleAction('accept')}
        >
          {t('notifications.acceptBtn')}
        </Button>
      </div>
    </div>
  )
}
