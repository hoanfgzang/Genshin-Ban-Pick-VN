import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonStyles'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { useAuthStore } from '@/features/auth/authStore'
import { useInventoryStore } from '@/features/inventory/inventoryStore'
import { useNotificationStore } from '@/features/notifications/notificationStore'
import { AvatarEditorDialog } from '@/features/profile/AvatarEditorDialog'
import { useT } from '@/i18n'
import { SettingsNavIcon } from './NavIcons'

interface UserMenuProps {
  compact?: boolean
  variant?: 'desktop' | 'compact' | 'drawer'
  onNavigate?: () => void
}

export function UserMenu({ compact = false, variant, onNavigate }: UserMenuProps) {
  const { t } = useT()
  const mode = variant ?? (compact ? 'compact' : 'desktop')
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const resetInventory = useInventoryStore((s) => s.reset)
  const resetNotifications = useNotificationStore((s) => s.reset)
  const navigate = useNavigate()

  const [open, setOpen] = useState(false)
  const [avatarDialogOpen, setAvatarDialogOpen] = useState(false)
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

  const onLogout = async () => {
    setOpen(false)
    onNavigate?.()
    await logout()
    resetInventory()
    resetNotifications()
    navigate('/login')
  }

  if (mode === 'drawer') {
    if (!user) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
          <span className="text-xs text-muted">{t('userMenu.notLoggedIn')}</span>
          <div className="flex items-center gap-2">
            <Link
              to="/register"
              onClick={onNavigate}
              className={buttonClass('secondary', 'sm', 'h-10 px-3.5 text-xs sm:text-sm')}
            >
              {t('nav.register')}
            </Link>
            <Link
              to="/login"
              onClick={onNavigate}
              className={buttonClass('primary', 'sm', 'h-10 px-3.5 text-xs sm:text-sm')}
            >
              {t('nav.login')}
            </Link>
          </div>
        </div>
      )
    }

    const displayName = user.isGuest ? t('userMenu.guest') : user.displayName

    return (
      <>
        <div className="flex flex-col gap-3 border-t border-line/60 pt-3">
          <Link
            to="/profile"
            onClick={onNavigate}
            className="flex min-h-11 min-w-0 items-center gap-2.5 py-1 transition hover:opacity-90"
          >
            <UserAvatar displayName={displayName} avatarUrl={user.avatarUrl} size="md" />
            <div className="flex min-w-0 flex-col leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="max-w-44 truncate text-sm font-semibold text-text">
                  {displayName}
                </span>
                {user.role === 'admin' && (
                  <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-bold text-gold-strong">
                    {user.isSuperAdmin ? t('userMenu.superAdmin') : t('userMenu.admin')}
                  </span>
                )}
                {user.isGuest && (
                  <span className="rounded bg-panel-2 px-1.5 py-0.5 text-[10px] text-muted">
                    {t('userMenu.guest')}
                  </span>
                )}
              </div>
              {!user.isGuest && <span className="text-xs text-muted">UID {user.uid}</span>}
            </div>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/settings"
              onClick={onNavigate}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 border border-line/70 px-3 text-xs font-medium text-text transition hover:border-gold/60 hover:text-gold-strong"
            >
              <SettingsNavIcon className="size-4 text-gold" />
              <span>{t('userMenu.settings')}</span>
            </Link>
            {!user.isGuest && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAvatarDialogOpen(true)}
                className="h-10 border border-line/70 px-3 text-xs"
              >
                {t('userMenu.changeAvatar')}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={onLogout}
              className="h-10 gap-1.5 px-3 text-xs text-danger hover:text-danger"
            >
              <LogoutIcon />
              <span>{t('userMenu.logout')}</span>
            </Button>
          </div>
        </div>
        {!user.isGuest && (
          <AvatarEditorDialog open={avatarDialogOpen} onOpenChange={setAvatarDialogOpen} />
        )}
      </>
    )
  }

  if (!user) {
    return (
      <Link
        to="/login"
        className={buttonClass(
          'primary',
          'sm',
          mode === 'compact' ? 'h-9 px-3 text-xs shrink-0' : 'shrink-0',
        )}
      >
        {t('nav.login')}
      </Link>
    )
  }

  const displayName = user.isGuest ? t('userMenu.guest') : user.displayName

  return (
    <div ref={containerRef} className="relative shrink-0">
      {mode === 'compact' ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title={displayName}
          aria-label={t('userMenu.accountAria', { name: displayName })}
          aria-expanded={open}
          aria-haspopup="menu"
          className="flex size-9 cursor-pointer items-center justify-center rounded-lg transition hover:bg-panel-2 sm:size-10"
        >
          <UserAvatar displayName={displayName} avatarUrl={user.avatarUrl} size="sm" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={t('userMenu.accountAria', { name: displayName })}
          aria-expanded={open}
          aria-haspopup="menu"
          className="flex cursor-pointer items-center gap-2 rounded-lg border border-transparent px-1.5 py-1 transition hover:border-line hover:bg-panel-2 sm:px-2"
        >
          <UserAvatar displayName={displayName} avatarUrl={user.avatarUrl} size="md" />
          <div className="hidden flex-col text-left leading-tight md:flex">
            <span className="max-w-32 truncate text-sm font-medium text-text">{displayName}</span>
            {!user.isGuest && <span className="text-[11px] text-muted">UID {user.uid}</span>}
          </div>
          {user.role === 'admin' && (
            <span className="hidden rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-bold text-gold-strong md:inline">
              {user.isSuperAdmin ? t('userMenu.superAdmin') : t('userMenu.admin')}
            </span>
          )}
          {user.isGuest && (
            <span className="hidden rounded bg-panel-2 px-1.5 py-0.5 text-[10px] text-muted md:inline">
              {t('userMenu.guest')}
            </span>
          )}
          <span aria-hidden="true" className="text-[10px] text-muted">
            {open ? '▴' : '▾'}
          </span>
        </button>
      )}

      {open && (
        <div
          role="menu"
          aria-label={t('userMenu.menuAria')}
          className="absolute right-0 z-50 mt-1.5 w-60 overflow-hidden rounded-xl border border-line bg-panel py-1.5 shadow-xl shadow-black/55"
        >
          <div className="flex items-center gap-2.5 border-b border-line/60 px-3.5 py-2.5">
            <UserAvatar displayName={displayName} avatarUrl={user.avatarUrl} size="md" />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-sm font-bold text-text">{displayName}</div>
              <div className="text-xs text-muted">
                {user.isGuest ? t('userMenu.guest') : `UID ${user.uid}`}
              </div>
            </div>
          </div>

          <div className="py-1">
            <Link
              to="/profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-text transition hover:bg-panel-2"
            >
              <ProfileIcon />
              <span>{t('userMenu.myProfile')}</span>
            </Link>

            {!user.isGuest && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false)
                    setAvatarDialogOpen(true)
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-text transition hover:bg-panel-2"
                >
                  <CameraIcon />
                  <span>{t('userMenu.changeAvatar')}</span>
                </button>

                <Link
                  to={`/players/${user.uid}`}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-text transition hover:bg-panel-2"
                >
                  <EyeUserIcon />
                  <span>{t('userMenu.viewPublicProfile')}</span>
                </Link>
              </>
            )}

            <Link
              to="/players"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-text transition hover:bg-panel-2"
            >
              <UsersIcon />
              <span>{t('userMenu.findPlayers')}</span>
            </Link>

            <Link
              to="/settings"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-text transition hover:bg-panel-2"
            >
              <SettingsNavIcon className="size-4 text-gold" />
              <span>{t('userMenu.settings')}</span>
            </Link>
          </div>

          <div className="border-t border-line/60 pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={onLogout}
              className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-danger transition hover:bg-danger/10"
            >
              <LogoutIcon />
              <span>{t('userMenu.logout')}</span>
            </button>
          </div>
        </div>
      )}

      {!user.isGuest && (
        <AvatarEditorDialog open={avatarDialogOpen} onOpenChange={setAvatarDialogOpen} />
      )}
    </div>
  )
}

function LogoutIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  )
}

function ProfileIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-gold" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6" />
    </svg>
  )
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-gold" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  )
}

function EyeUserIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-gold" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function UsersIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-gold" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}
