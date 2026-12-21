import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Dialog } from '@/components/ui/Dialog'
import { Spinner } from '@/components/ui/Spinner'
import { toast } from '@/components/ui/toast'
import { errorMessage, useAuthStore } from '@/features/auth/authStore'
import { formatDate, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { adminUserService, type AdminUserItem, type CatalogSyncStatus, type ManagedRole } from '@/services'

const SECRET_STORAGE_KEY = 'gbp_admin_secret_key'

function readSessionSecret(): string {
  try {
    return sessionStorage.getItem(SECRET_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function AdminUsersPage() {
  const { locale, t } = useT()
  const user = useAuthStore((s) => s.user)
  const isSuperAdmin = Boolean(user?.isSuperAdmin)

  const [storedSecret, setStoredSecret] = useState<string>(() => readSessionSecret())
  const [secretInput, setSecretInput] = useState('')
  const [unlocking, setUnlocking] = useState(false)

  const [users, setUsers] = useState<AdminUserItem[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<ManagedRole | 'all'>('all')
  const [reloadTick, setReloadTick] = useState(0)

  const [quickUid, setQuickUid] = useState('')
  const [quickRole, setQuickRole] = useState<ManagedRole>('admin')
  const [quickSubmitting, setQuickSubmitting] = useState(false)

  const [confirmTarget, setConfirmTarget] = useState<{
    item: AdminUserItem
    nextRole: ManagedRole
  } | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const [syncStatus, setSyncStatus] = useState<CatalogSyncStatus | null>(null)
  const [syncChecking, setSyncChecking] = useState(false)

  const activeSecret = isSuperAdmin ? undefined : storedSecret.trim() || undefined
  const hasAccess = isSuperAdmin || Boolean(activeSecret)

  useEffect(() => {
    if (!isSuperAdmin) return
    let mounted = true
    void adminUserService
      .getCatalogSyncStatus()
      .then((status) => {
        if (mounted) setSyncStatus(status)
      })
      .catch(() => {
        // ignore silent status fetch failure
      })
    return () => {
      mounted = false
    }
  }, [isSuperAdmin, reloadTick])

  const handleManualSyncCheck = async () => {
    setSyncChecking(true)
    try {
      const res = await adminUserService.triggerCatalogSyncCheck()
      setSyncStatus(res)
      if (res.lastStatus === 'error') {
        toast.error(res.lastError ?? t('admin.sync.statusError'))
      } else if (res.newCharacters.length > 0) {
        toast.success(
          t('admin.sync.foundToast', {
            count: res.newCharacters.length,
            users: res.notifiedUsers,
          }),
        )
      } else {
        toast.info(t('admin.sync.noNewToast'))
      }
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSyncChecking(false)
    }
  }

  useEffect(() => {
    if (!hasAccess) return
    let mounted = true
    const timer = setTimeout(() => {
      void (async () => {
        setLoading(true)
        try {
          const list = await adminUserService.list(
            { q: query, role: roleFilter },
            activeSecret,
          )
          if (mounted) setUsers(list)
        } catch (err) {
          if (mounted) toast.error(errorMessage(err))
        } finally {
          if (mounted) setLoading(false)
        }
      })()
    }, 150)

    return () => {
      mounted = false
      clearTimeout(timer)
    }
  }, [hasAccess, query, roleFilter, activeSecret, reloadTick])

  const handleUnlockWithSecret = async (e: React.FormEvent) => {
    e.preventDefault()
    const candidate = secretInput.trim()
    if (!candidate) {
      toast.error(t('admin.secretEnterToast'))
      return
    }
    setUnlocking(true)
    try {
      const list = await adminUserService.list({ q: '', role: 'all' }, candidate)
      try {
        sessionStorage.setItem(SECRET_STORAGE_KEY, candidate)
      } catch {
        // ignore storage errors
      }
      setStoredSecret(candidate)
      setSecretInput('')
      setUsers(list)
      toast.success(t('admin.secretUnlockedToast'))
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setUnlocking(false)
    }
  }

  const handleLockSecret = () => {
    try {
      sessionStorage.removeItem(SECRET_STORAGE_KEY)
    } catch {
      // ignore storage errors
    }
    setStoredSecret('')
    setUsers([])
    toast.info(t('admin.secretClearedToast'))
  }

  const handleQuickAssign = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanUid = quickUid.trim()
    if (!/^\d{9,10}$/.test(cleanUid)) {
      toast.error(t('admin.quick.uidInvalidToast'))
      return
    }
    setQuickSubmitting(true)
    try {
      const updated = await adminUserService.updateRoleByUid(cleanUid, quickRole, activeSecret)
      toast.success(
        t('admin.quick.updatedToast', {
          name: updated.displayName,
          uid: updated.uid,
          role: updated.role === 'admin' ? t('userMenu.admin') : t('common.player'),
        }),
      )
      setQuickUid('')
      setReloadTick((tick) => tick + 1)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setQuickSubmitting(false)
    }
  }

  const handleConfirmChangeRole = async () => {
    if (!confirmTarget) return
    const { item, nextRole } = confirmTarget
    setUpdatingId(item.id)
    try {
      const updated = await adminUserService.updateRole(item.id, nextRole, activeSecret)
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)))
      toast.success(
        nextRole === 'admin'
          ? t('admin.table.promotedToast', { name: updated.displayName, uid: updated.uid })
          : t('admin.table.demotedToast', { name: updated.displayName, uid: updated.uid }),
      )
      setConfirmTarget(null)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setUpdatingId(null)
    }
  }

  if (!hasAccess) {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-5 py-6">
        <section className="panel border-gold/30 p-6">
          <h1 className="text-xl font-extrabold text-gold-strong">{t('admin.pageTitle')}</h1>
          <p className="mt-2 text-sm text-muted">
            {t('admin.noAccessLead')}{' '}
            <strong className="text-text">{t('admin.noAccessSuperAdmin')}</strong>.{' '}
            {user && !user.isGuest && user.role === 'admin'
              ? t('admin.noAccessRegularAdmin')
              : t('admin.noAccessOther')}
          </p>

          <form onSubmit={handleUnlockWithSecret} className="mt-5 flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-text">{t('admin.secretInputLabel')}</span>
              <input
                type="password"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder={t('admin.secretPlaceholder')}
                className="h-11 rounded-lg border border-line bg-bg/60 px-3 text-sm text-text focus:border-gold focus:outline-none"
              />
            </label>
            <Button type="submit" variant="primary" loading={unlocking}>
              {t('admin.secretUnlockBtn')}
            </Button>
          </form>
        </section>
      </div>
    )
  }

  const adminCount = users.filter((u) => u.role === 'admin').length
  const playerCount = users.filter((u) => u.role === 'player').length

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gold-strong">{t('admin.pageTitle')}</h1>
          <p className="text-sm text-muted">
            {t('admin.headerDescPrefix')} <code>ADMIN_SECRET_KEY</code> {t('admin.headerDescSuffix')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isSuperAdmin && activeSecret && (
            <Button size="sm" variant="danger" onClick={handleLockSecret}>
              {t('admin.secretLockBtn')}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => setReloadTick((tick) => tick + 1)}>
            {t('common.refresh')}
          </Button>
        </div>
      </div>

      {/* Khối đồng bộ nhân vật tự động (chỉ Super Admin) */}
      {isSuperAdmin && (
        <section className="panel border-gold/30 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-text">{t('admin.sync.title')}</h2>
              <p className="mt-0.5 text-xs text-muted">
                {t('admin.sync.desc', { days: syncStatus?.intervalDays ?? 1 })}
              </p>
            </div>
            <Button
              size="sm"
              variant="primary"
              loading={syncChecking}
              onClick={handleManualSyncCheck}
            >
              {t('admin.sync.checkNowBtn')}
            </Button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            <div className="rounded-lg border border-line/70 bg-bg/40 px-3 py-2">
              <div className="text-muted">{t('admin.sync.statusLabel')}</div>
              <div className="mt-0.5 font-semibold text-text">
                {syncStatus?.lastStatus === 'ok'
                  ? t('admin.sync.statusOk')
                  : syncStatus?.lastStatus === 'error'
                    ? t('admin.sync.statusError')
                    : t('admin.sync.never')}
              </div>
            </div>
            <div className="rounded-lg border border-line/70 bg-bg/40 px-3 py-2">
              <div className="text-muted">{t('admin.sync.lastChecked')}</div>
              <div className="mt-0.5 font-semibold text-text">
                {syncStatus?.lastCheckedAt
                  ? formatDate(syncStatus.lastCheckedAt, locale)
                  : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-line/70 bg-bg/40 px-3 py-2">
              <div className="text-muted">{t('admin.sync.nextCheck')}</div>
              <div className="mt-0.5 font-semibold text-text">
                {syncStatus?.nextCheckAt ? formatDate(syncStatus.nextCheckAt, locale) : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-line/70 bg-bg/40 px-3 py-2">
              <div className="text-muted">{t('admin.sync.dynamicCount')}</div>
              <div className="mt-0.5 font-semibold text-gold-strong">
                {syncStatus?.dynamicCharacterCount ?? 0}
              </div>
            </div>
          </div>

          {syncStatus?.lastError && (
            <p className="mt-2 text-xs text-danger">{syncStatus.lastError}</p>
          )}
        </section>
      )}

      {/* Khối cấp/hạ quyền nhanh theo UID */}
      <section className="panel border-gold/30 p-4">
        <h2 className="text-sm font-bold text-text">{t('admin.quick.title')}</h2>
        <form onSubmit={handleQuickAssign} className="mt-3 flex flex-wrap items-center gap-2.5">
          <input
            value={quickUid}
            onChange={(e) => setQuickUid(e.target.value)}
            placeholder={t('admin.quick.uidPlaceholder')}
            maxLength={10}
            className="h-10 min-w-56 flex-1 rounded-lg border border-line bg-bg/60 px-3 font-mono text-sm text-text focus:border-gold focus:outline-none"
          />
          <select
            value={quickRole}
            onChange={(e) => setQuickRole(e.target.value as ManagedRole)}
            aria-label={t('admin.quick.roleAria')}
            className="h-10 rounded-lg border border-line bg-panel px-3 text-sm text-text focus:border-gold focus:outline-none"
          >
            <option value="admin">{t('admin.quick.roleAdminOption')}</option>
            <option value="player">{t('admin.quick.rolePlayerOption')}</option>
          </select>
          <Button type="submit" variant="primary" loading={quickSubmitting}>
            {t('admin.quick.applyBtn')}
          </Button>
        </form>
      </section>

      {/* Thanh tìm kiếm & lọc */}
      <section className="panel flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('admin.searchPlaceholder')}
            className="h-10 min-w-60 flex-1 rounded-lg border border-line bg-bg/60 px-3 text-sm text-text focus:border-gold focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip active={roleFilter === 'all'} onClick={() => setRoleFilter('all')}>
              {t('common.all')} ({users.length})
            </Chip>
            <Chip active={roleFilter === 'admin'} onClick={() => setRoleFilter('admin')}>
              {t('userMenu.admin')} ({adminCount})
            </Chip>
            <Chip active={roleFilter === 'player'} onClick={() => setRoleFilter('player')}>
              {t('common.player')} ({playerCount})
            </Chip>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-left text-sm">
            <thead className="bg-panel-2 text-xs text-muted">
              <tr>
                <th className="px-3 py-2.5">{t('admin.table.account')}</th>
                <th className="px-3 py-2.5">{t('admin.table.uid')}</th>
                <th className="px-3 py-2.5 text-center">{t('admin.table.inventory')}</th>
                <th className="px-3 py-2.5">{t('admin.table.createdAt')}</th>
                <th className="px-3 py-2.5">{t('admin.table.role')}</th>
                <th className="px-3 py-2.5 text-right">{t('admin.table.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-muted">
                    <div className="inline-flex items-center gap-2">
                      <Spinner className="size-4" />
                      <span>{t('admin.loadingUsers')}</span>
                    </div>
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-muted">
                    {t('admin.emptyUsers')}
                  </td>
                </tr>
              ) : (
                users.map((item) => {
                  const isSelf = Boolean(user && !user.isGuest && user.id === item.id)
                  const isProtected = item.isSeedAdmin || isSelf
                  return (
                    <tr key={item.id} className={item.role === 'admin' ? 'bg-gold/5' : undefined}>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-text">{item.displayName}</span>
                          {isSelf && (
                            <span className="rounded bg-hydro/20 px-1.5 py-0.5 text-[10px] font-bold text-hydro">
                              {t('admin.table.you')}
                            </span>
                          )}
                        </div>
                        {item.email && <div className="text-xs text-muted">{item.email}</div>}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs font-bold text-gold-strong">
                        {item.uid}
                      </td>
                      <td className="px-3 py-2.5 text-center text-xs text-muted">
                        {item.ownedCount}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted">
                        {formatDate(item.createdAt, locale)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cn(
                            'inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold',
                            item.isSeedAdmin
                              ? 'bg-gold/25 text-gold-strong'
                              : item.role === 'admin'
                                ? 'bg-hydro/20 text-hydro'
                                : 'bg-panel-2 text-muted',
                          )}
                        >
                          {item.isSeedAdmin
                            ? t('userMenu.superAdmin')
                            : item.role === 'admin'
                              ? t('userMenu.admin')
                              : t('common.player')}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {item.role === 'player' ? (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => setConfirmTarget({ item, nextRole: 'admin' })}
                          >
                            {t('admin.table.promoteBtn')}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={isProtected}
                            title={
                              item.isSeedAdmin
                                ? t('admin.table.titleSeedProtected')
                                : isSelf
                                  ? t('admin.table.titleSelfProtected')
                                  : t('admin.table.titleDemote')
                            }
                            onClick={() => setConfirmTarget({ item, nextRole: 'player' })}
                          >
                            {item.isSeedAdmin ? t('admin.table.protected') : t('admin.table.demoteBtn')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Dialog
        open={Boolean(confirmTarget)}
        onOpenChange={(open) => !open && setConfirmTarget(null)}
        title={
          confirmTarget?.nextRole === 'admin'
            ? t('admin.confirm.promoteTitle')
            : t('admin.confirm.demoteTitle')
        }
        description={
          confirmTarget
            ? confirmTarget.nextRole === 'admin'
              ? t('admin.confirm.promoteDesc', {
                  name: confirmTarget.item.displayName,
                  uid: confirmTarget.item.uid,
                })
              : t('admin.confirm.demoteDesc', {
                  name: confirmTarget.item.displayName,
                  uid: confirmTarget.item.uid,
                })
            : undefined
        }
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setConfirmTarget(null)}
              disabled={Boolean(updatingId)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant={confirmTarget?.nextRole === 'admin' ? 'primary' : 'danger'}
              loading={Boolean(updatingId)}
              onClick={handleConfirmChangeRole}
            >
              {confirmTarget?.nextRole === 'admin'
                ? t('admin.confirm.promoteTitle')
                : t('admin.confirm.demoteTitle')}
            </Button>
          </>
        }
      >
        <p className="text-xs text-muted">{t('admin.confirm.note')}</p>
      </Dialog>
    </div>
  )
}
