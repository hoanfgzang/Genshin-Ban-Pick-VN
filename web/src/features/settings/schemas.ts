import { z } from 'zod'
import { t as defaultT, type TranslateFn } from '@/i18n'

export function createProfileSettingsSchema(
  requireEmail = false,
  translate: TranslateFn = defaultT,
) {
  const emailField = z.email(translate('auth.val.emailInvalid'))

  return z.object({
    displayName: z
      .string()
      .trim()
      .min(2, translate('auth.val.displayNameMin'))
      .max(30, translate('auth.val.displayNameMax')),
    email: z
      .string()
      .trim()
      .refine((v) => !requireEmail || v.length > 0, translate('auth.val.emailRequired'))
      .refine((v) => !v || emailField.safeParse(v).success, translate('auth.val.emailInvalid')),
  })
}

export type ProfileSettingsValues = z.infer<ReturnType<typeof createProfileSettingsSchema>>

export function createChangePasswordSchema(translate: TranslateFn = defaultT) {
  return z
    .object({
      currentPassword: z
        .string()
        .min(1, translate('settings.password.val.currentRequired'))
        .max(72, translate('auth.val.passwordMax')),
      newPassword: z
        .string()
        .min(8, translate('auth.val.passwordMin'))
        .max(72, translate('auth.val.passwordMax')),
      confirmNewPassword: z.string(),
    })
    .refine((v) => v.newPassword === v.confirmNewPassword, {
      path: ['confirmNewPassword'],
      message: translate('auth.val.confirmMismatch'),
    })
    .refine((v) => !v.currentPassword || v.newPassword !== v.currentPassword, {
      path: ['newPassword'],
      message: translate('settings.password.val.sameAsCurrent'),
    })
}

export type ChangePasswordValues = z.infer<ReturnType<typeof createChangePasswordSchema>>
