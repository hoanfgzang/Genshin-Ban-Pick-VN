import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { useT } from '@/i18n'
import { authService } from '@/services'
import { errorMessage, useAuthStore } from './authStore'
import { createRegisterSchema, type RegisterValues } from './schemas'

export function RegisterForm({ onSuccess }: { onSuccess: () => void }) {
  const { t } = useT()
  const registerUser = useAuthStore((s) => s.register)
  const [formError, setFormError] = useState<string | null>(null)
  const [requireEmail, setRequireEmail] = useState(false)

  useEffect(() => {
    let mounted = true
    void authService.getConfig().then((cfg) => {
      if (mounted) setRequireEmail(cfg.requireEmail)
    })
    return () => {
      mounted = false
    }
  }, [])

  const schema = createRegisterSchema(requireEmail, t)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(schema),
    defaultValues: { uid: '', displayName: '', email: '', password: '', confirmPassword: '' },
  })

  const onSubmit = handleSubmit(async ({ uid, displayName, email, password }) => {
    setFormError(null)
    try {
      await registerUser({ uid, displayName, email: email || undefined, password })
      onSuccess()
    } catch (err) {
      setFormError(errorMessage(err))
    }
  })

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {formError && (
        <div role="alert" className="rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-sm text-danger">
          {formError}
        </div>
      )}
      <Input
        label={t('auth.uidLabel')}
        inputMode="numeric"
        placeholder={t('auth.uidRegisterPlaceholder')}
        autoComplete="username"
        autoFocus
        hint={t('auth.uidRegisterHint')}
        error={errors.uid?.message}
        {...register('uid')}
      />
      <Input
        label={t('auth.displayNameLabel')}
        placeholder={t('auth.displayNamePlaceholder')}
        autoComplete="nickname"
        error={errors.displayName?.message}
        {...register('displayName')}
      />
      <Input
        label={requireEmail ? t('auth.emailLabelRequired') : t('auth.emailLabelOptional')}
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <Input
        label={t('auth.passwordLabel')}
        type="password"
        autoComplete="new-password"
        hint={t('auth.passwordHintMin')}
        error={errors.password?.message}
        {...register('password')}
      />
      <Input
        label={t('auth.confirmPasswordLabel')}
        type="password"
        autoComplete="new-password"
        error={errors.confirmPassword?.message}
        {...register('confirmPassword')}
      />
      <Button type="submit" variant="primary" size="lg" loading={isSubmitting}>
        {t('auth.registerSubmit')}
      </Button>
    </form>
  )
}
