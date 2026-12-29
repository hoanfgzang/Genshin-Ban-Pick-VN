import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonStyles'
import { toast } from '@/components/ui/toast'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { CHARACTERS, EFFECTIVE_CHARACTER_COUNT } from '@/domain/characters'
import type { Inventory } from '@/domain/inventory'
import { errorMessage, useAuthStore } from '@/features/auth/authStore'
import { CostCheckerDialog } from '@/features/cost/CostCheckerDialog'
import { useNotificationStore } from '@/features/notifications/notificationStore'
import { AvatarEditorDialog } from '@/features/profile/AvatarEditorDialog'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { User } from '@/services'
import { useInventoryStore, type SaveState } from './inventoryStore'

interface Props {
  user: User
  inventory: Inventory
  saveState: SaveState
}

export function InventorySummary({ user, inventory, saveState }: Props) {
  const { t } = useT()
  const navigate = useNavigate()
  const logout = useAuthStore((s) => s.logout)
  const updateProfile = useAuthStore((s) => s.updateProfile)
  const resetInventory = useInventoryStore((s) => s.reset)
  const resetNotifications = useNotificationStore((s) => s.reset)

  const [avatarOpen, setAvatarOpen] = useState(false)
  const [costCheckOpen, setCostCheckOpen] = useState(false)
  const [togglingPrivacy, setTogglingPrivacy] = useState(false)

  const owned = Object.values(inventory.characters)
  const bySlug = new Map(CHARACTERS.map((c) => [c.slug, c]))
  const five = owned.filter((o) => bySlug.get(o.slug)?.rarity === 5).length
  const totalC = owned.reduce((s, o) => s + o.constellation, 0)
  const lv = (n: number) => owned.filter((o) => o.level === n).length
  const pct = EFFECTIVE_CHARACTER_COUNT
    ? Math.min(100, Math.round((owned.length / EFFECTIVE_CHARACTER_COUNT) * 100))
    : 0
  const displayName = user.isGuest ? t('userMenu.guest') : user.displayName
  const isInventoryPublic = user.isInventoryPublic ?? true

  const stats = [
    { label: '5★', value: five },
    { label: '4★', value: owned.length - five },
    { label: t('inventory.statTotalC'), value: totalC },
    { label: 'Lv 90', value: lv(90) },
    { label: 'Lv 95', value: lv(95) },
    { label: 'Lv 100', value: lv(100) },
  ]

  const handleTogglePrivacy = async () => {
    if (user.isGuest) return
    setTogglingPrivacy(true)
    try {
      const nextPublic = !isInventoryPublic
      await updateProfile({ isInventoryPublic: nextPublic })
      toast.success(
        nextPublic ? t('profile.privacyPublicToast') : t('profile.privacyHiddenToast'),
      )
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setTogglingPrivacy(false)
    }
  }

  const handleLogout = async () => {
    await logout()
    resetInventory()
    resetNotifications()
    navigate('/login')
  }

  return (
    <section
      className="panel flex flex-col gap-5 p-5 md:flex-row md:items-center"
      aria-label={t('inventory.summaryAria')}
    >
      <div className="flex items-start gap-4 sm:items-center">
        {user.isGuest ? (
          <UserAvatar displayName={displayName} avatarUrl={user.avatarUrl} size="xl" />
        ) : (
          <button
            type="button"
            onClick={() => setAvatarOpen(true)}
            title={t('userMenu.changeAvatar')}
            aria-label={t('userMenu.changeAvatar')}
            className="group relative shrink-0 cursor-pointer rounded-full focus:outline-none focus:ring-2 focus:ring-gold"
          >
            <UserAvatar displayName={displayName} avatarUrl={user.avatarUrl} size="xl" />
            <span className="absolute right-0 bottom-0 flex size-6 items-center justify-center rounded-full border border-gold/60 bg-panel text-gold-strong shadow-md transition group-hover:scale-105 group-hover:bg-gold group-hover:text-bg">
              <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
            </span>
          </button>
        )}

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-bold">{displayName}</h1>
            {user.role === 'admin' && (
              <span className="rounded bg-gold/20 px-2 py-0.5 text-xs font-bold text-gold-strong">
                {user.isSuperAdmin ? t('userMenu.superAdmin') : t('userMenu.admin')}
              </span>
            )}
          </div>
          <p className="text-sm text-muted">
            {user.isGuest
              ? t('inventory.guestSubline')
              : `UID: ${user.uid}${user.email ? ` · ${user.email}` : ''}`}
          </p>
          <SaveIndicator state={saveState} />

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {!user.isGuest && (
              <>
                <button
                  type="button"
                  onClick={handleTogglePrivacy}
                  disabled={togglingPrivacy}
                  aria-pressed={isInventoryPublic}
                  className={cn(
                    'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition',
                    isInventoryPublic
                      ? 'border-success/50 bg-success/10 text-success hover:border-success'
                      : 'border-line bg-panel-2 text-muted hover:text-text',
                  )}
                >
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      isInventoryPublic ? 'bg-success' : 'bg-muted',
                    )}
                  />
                  <span>
                    {isInventoryPublic ? t('profile.privacyPublic') : t('profile.privacyHidden')}
                  </span>
                </button>

                <Link
                  to={`/players/${user.uid}`}
                  className={buttonClass('secondary', 'sm', 'h-7 px-2.5 text-xs')}
                >
                  {t('profile.publicViewBtn')}
                </Link>
              </>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setCostCheckOpen(true)}
              className="h-7 px-2.5 text-xs"
            >
              {t('cost.button')}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              className="h-7 px-2.5 text-xs text-danger hover:text-danger"
            >
              {t('userMenu.logout')}
            </Button>
          </div>
        </div>
      </div>

      <div className="flex-1 md:px-4">
        <div className="mb-1.5 flex items-baseline justify-between text-sm">
          <span className="text-muted">{t('inventory.ownedLabel')}</span>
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
          aria-label={t('inventory.ownedProgressAria')}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-gold to-gold-strong transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6 md:w-auto">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg bg-bg/50 px-2 py-2 text-center sm:px-3">
            <dt className="text-[11px] leading-tight text-muted">{s.label}</dt>
            <dd className="text-lg font-bold">{s.value}</dd>
          </div>
        ))}
      </dl>

      {!user.isGuest && <AvatarEditorDialog open={avatarOpen} onOpenChange={setAvatarOpen} />}

      <CostCheckerDialog
        mode="profile"
        open={costCheckOpen}
        onOpenChange={setCostCheckOpen}
        playerName={displayName}
        ownedCharacters={Object.fromEntries(
          Object.entries(inventory.characters).map(([slug, entry]) => [
            slug,
            { slug, constellation: entry.constellation, level: entry.level },
          ]),
        )}
      />
    </section>
  )
}

function SaveIndicator({ state }: { state: SaveState }) {
  const { t } = useT()
  const map: Record<SaveState, { text: string; cls: string } | null> = {
    idle: null,
    saving: { text: t('inventory.saveState.saving'), cls: 'text-muted' },
    saved: { text: t('inventory.saveState.saved'), cls: 'text-success' },
    error: { text: t('inventory.saveState.error'), cls: 'text-danger' },
  }
  const v = map[state]
  return (
    <p className={`mt-0.5 h-4 text-xs ${v?.cls ?? ''}`} role="status" aria-live="polite">
      {v?.text}
    </p>
  )
}
