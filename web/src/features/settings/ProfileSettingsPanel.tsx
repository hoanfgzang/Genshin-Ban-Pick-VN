import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonStyles'
import { Input } from '@/components/ui/Input'
import { toast } from '@/components/ui/toast'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { errorMessage, useAuthStore } from '@/features/auth/authStore'
import { AvatarEditorDialog } from '@/features/profile/AvatarEditorDialog'
import { formatDate, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { authService } from '@/services'
import {
  createChangePasswordSchema,
  createProfileSettingsSchema,
  type ChangePasswordValues,
  type ProfileSettingsValues,
} from './schemas'

export function ProfileSettingsPanel() {
  const { locale, t } = useT()
  const user = useAuthStore((s) => s.user)
  const updateProfile = useAuthStore((s) => s.updateProfile)
  const changePassword = useAuthStore((s) => s.changePassword)

  const [avatarOpen, setAvatarOpen] = useState(false)
  const [requireEmail, setRequireEmail] = useState(false)
  const [isPublic, setIsPublic] = useState<boolean>(user?.isInventoryPublic ?? true)
  const [savingInfo, setSavingInfo] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)

  useEffect(() => {
    let active = true
    void authService.getConfig().then((cfg) => {
      if (active) setRequireEmail(cfg.requireEmail)
    })
    return () => {
      active = false
    }
  }, [])

  const profileForm = useForm<ProfileSettingsValues>({
    resolver: zodResolver(createProfileSettingsSchema(requireEmail, t)),
    defaultValues: {
      displayName: user?.displayName ?? '',
      email: user?.email ?? '',
    },
  })

  const passwordForm = useForm<ChangePasswordValues>({
    resolver: zodResolver(createChangePasswordSchema(t)),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmNewPassword: '',
    },
  })

  if (!user || user.isGuest) {
    return (
      <section className="flex flex-col items-start gap-5 border-t border-line/40 py-6 lg:border-t-0 lg:pt-0">
        <div className="space-y-2">
          <h2 className="text-xl font-bold text-text">{t('settings.profile.guestTitle')}</h2>
          <p className="max-w-lg text-sm leading-relaxed text-muted">
            {t('settings.profile.guestDesc')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/login?redirect=%2Fsettings" className={buttonClass('primary', 'md')}>
            {t('nav.login')}
          </Link>
          <Link
            to="/register?redirect=%2Fsettings"
            className="inline-flex h-10 items-center border-b border-gold/60 px-1 text-sm font-semibold text-gold-strong transition hover:border-gold-strong hover:text-text"
          >
            {t('nav.register')}
          </Link>
        </div>
      </section>
    )
  }

  const currentIsPublic = user.isInventoryPublic ?? true
  const privacyChanged = isPublic !== currentIsPublic
  const infoDirty = profileForm.formState.isDirty || privacyChanged

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(user.uid)
      toast.success(t('players.copyUidSuccess', { uid: user.uid }))
    } catch {
      toast.info(`UID: ${user.uid}`)
    }
  }

  const onSaveInfo = async (values: ProfileSettingsValues) => {
    setSavingInfo(true)
    try {
      const updated = await updateProfile({
        displayName: values.displayName.trim(),
        email: values.email.trim() ? values.email.trim() : null,
        isInventoryPublic: isPublic,
      })
      profileForm.reset({
        displayName: updated.displayName,
        email: updated.email ?? '',
      })
      setIsPublic(updated.isInventoryPublic ?? true)
      toast.success(t('settings.profile.infoSavedToast'))
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSavingInfo(false)
    }
  }

  const onChangePassword = async (values: ChangePasswordValues) => {
    setSavingPassword(true)
    try {
      await changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      })
      passwordForm.reset({
        currentPassword: '',
        newPassword: '',
        confirmNewPassword: '',
      })
      toast.success(t('settings.password.savedToast'))
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSavingPassword(false)
    }
  }

  return (
    <div className="divide-y divide-line/60">
      {/* Section 1: Avatar & Account Summary */}
      <section className="pb-8 pt-0">
        <div className="mb-5">
          <h2 className="text-base font-bold text-text">{t('settings.profile.avatarCardTitle')}</h2>
          <p className="mt-1 text-xs text-muted">{t('settings.profile.avatarCardDesc')}</p>
        </div>

        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setAvatarOpen(true)}
              aria-label={t('settings.profile.changeAvatarBtn')}
              className="group relative shrink-0 cursor-pointer rounded-full focus:outline-none focus:ring-2 focus:ring-gold"
            >
              <UserAvatar displayName={user.displayName} avatarUrl={user.avatarUrl} size="xl" />
              <span className="absolute right-0 bottom-0 flex size-6 items-center justify-center rounded-full border border-gold/60 bg-bg text-gold-strong shadow-md transition group-hover:scale-105 group-hover:bg-gold group-hover:text-bg">
                <svg
                  viewBox="0 0 24 24"
                  className="size-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  aria-hidden="true"
                >
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
              </span>
            </button>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-lg font-bold text-text">{user.displayName}</span>
                {user.role === 'admin' && (
                  <span className="border-l border-gold/50 pl-2 text-[11px] font-bold tracking-wider text-gold-strong uppercase">
                    {user.isSuperAdmin ? t('userMenu.superAdmin') : t('userMenu.admin')}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                <span className="font-mono text-text/90">UID {user.uid}</span>
                <button
                  type="button"
                  onClick={handleCopyUid}
                  className="cursor-pointer border-b border-gold/50 text-[11px] font-medium text-gold transition hover:border-gold-strong hover:text-gold-strong"
                >
                  {t('settings.profile.copyUidBtn')}
                </button>
              </div>
              <p className="text-xs text-muted">
                {t('settings.profile.joinedAt', { date: formatDate(user.createdAt, locale) })}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-4">
            <Button variant="secondary" size="sm" onClick={() => setAvatarOpen(true)}>
              {t('settings.profile.changeAvatarBtn')}
            </Button>
            <Link
              to={`/players/${user.uid}`}
              className="border-b border-line pb-0.5 text-xs font-semibold text-muted transition hover:border-gold-strong hover:text-gold-strong"
            >
              {t('profile.publicViewBtn')}
            </Link>
          </div>
        </div>
      </section>

      {/* Section 2: Display Name, Email & Privacy */}
      <section className="py-8">
        <div className="mb-5">
          <h2 className="text-base font-bold text-text">{t('settings.profile.infoCardTitle')}</h2>
          <p className="mt-1 text-xs text-muted">{t('settings.profile.infoCardDesc')}</p>
        </div>

        <form onSubmit={profileForm.handleSubmit(onSaveInfo)} className="flex flex-col gap-5" noValidate>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Input
              label={t('auth.uidLabel')}
              value={user.uid}
              disabled
              readOnly
              hint={t('settings.profile.uidReadonlyHint')}
              className="opacity-75"
            />
            <Input
              label={t('auth.displayNameLabel')}
              placeholder={t('auth.displayNamePlaceholder')}
              autoComplete="nickname"
              error={profileForm.formState.errors.displayName?.message}
              {...profileForm.register('displayName')}
            />
          </div>

          <Input
            label={requireEmail ? t('auth.emailLabelRequired') : t('auth.emailLabelOptional')}
            type="email"
            placeholder={t('auth.emailPlaceholder')}
            autoComplete="email"
            hint={requireEmail ? undefined : t('settings.profile.emailClearHint')}
            error={profileForm.formState.errors.email?.message}
            {...profileForm.register('email')}
          />

          <div className="flex items-center justify-between gap-4 border-t border-line/40 pt-5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-text">
                {t('settings.profile.privacyLabel')}
              </p>
              <p className="mt-0.5 text-xs text-muted">{t('settings.profile.privacyDesc')}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isPublic}
              aria-label={t('settings.profile.privacyLabel')}
              onClick={() => setIsPublic((v) => !v)}
              className={cn(
                'relative inline-flex h-5.5 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors',
                isPublic ? 'border-gold bg-gold/30' : 'border-line bg-panel-2',
              )}
            >
              <span
                className={cn(
                  'inline-block size-3.5 rounded-full shadow transition-transform',
                  isPublic ? 'translate-x-5 bg-gold-strong' : 'translate-x-1 bg-muted',
                )}
              />
            </button>
          </div>

          <div className="flex justify-end pt-1">
            <Button type="submit" variant="primary" loading={savingInfo} disabled={!infoDirty}>
              {t('settings.profile.saveInfoBtn')}
            </Button>
          </div>
        </form>
      </section>

      {/* Section 3: Change Password */}
      <section className="pt-8">
        <div className="mb-5">
          <h2 className="text-base font-bold text-text">{t('settings.password.cardTitle')}</h2>
          <p className="mt-1 text-xs text-muted">{t('settings.password.cardDesc')}</p>
        </div>

        <form
          onSubmit={passwordForm.handleSubmit(onChangePassword)}
          className="flex flex-col gap-5"
          noValidate
        >
          <Input
            label={t('settings.password.currentLabel')}
            type="password"
            placeholder={t('settings.password.currentPlaceholder')}
            autoComplete="current-password"
            error={passwordForm.formState.errors.currentPassword?.message}
            {...passwordForm.register('currentPassword')}
          />

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Input
              label={t('settings.password.newLabel')}
              type="password"
              placeholder={t('settings.password.newPlaceholder')}
              autoComplete="new-password"
              error={passwordForm.formState.errors.newPassword?.message}
              {...passwordForm.register('newPassword')}
            />
            <Input
              label={t('settings.password.confirmLabel')}
              type="password"
              placeholder={t('settings.password.confirmPlaceholder')}
              autoComplete="new-password"
              error={passwordForm.formState.errors.confirmNewPassword?.message}
              {...passwordForm.register('confirmNewPassword')}
            />
          </div>

          <div className="flex justify-end pt-1">
            <Button type="submit" variant="primary" loading={savingPassword}>
              {t('settings.password.submitBtn')}
            </Button>
          </div>
        </form>
      </section>

      <AvatarEditorDialog open={avatarOpen} onOpenChange={setAvatarOpen} />
    </div>
  )
}
