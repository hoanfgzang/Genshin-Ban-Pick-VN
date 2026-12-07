import { z } from 'zod'
import { t as defaultT, type TranslateFn } from '@/i18n'

export function createLoginSchema(translate: TranslateFn = defaultT) {
  return z.object({
    uid: z.string().trim().min(1, translate('auth.val.uidRequired')),
    password: z.string().min(1, translate('auth.val.passwordRequired')),
    remember: z.boolean(),
  })
}

export const loginSchema = createLoginSchema()
export type LoginValues = z.infer<typeof loginSchema>

export function createRegisterSchema(
  requireEmail = false,
  translate: TranslateFn = defaultT,
) {
  const uid = z
    .string()
    .trim()
    .regex(/^\d{9,10}$/, translate('auth.val.uidFormat'))

  const displayName = z
    .string()
    .trim()
    .min(2, translate('auth.val.displayNameMin'))
    .max(30, translate('auth.val.displayNameMax'))

  const password = z
    .string()
    .min(8, translate('auth.val.passwordMin'))
    .max(72, translate('auth.val.passwordMax'))

  const emailField = z.email(translate('auth.val.emailInvalid'))

  return z
    .object({
      uid,
      displayName,
      email: z
        .string()
        .trim()
        .refine((v) => !requireEmail || v.length > 0, translate('auth.val.emailRequired'))
        .refine((v) => !v || emailField.safeParse(v).success, translate('auth.val.emailInvalid')),
      password,
      confirmPassword: z.string(),
    })
    .refine((v) => v.password === v.confirmPassword, {
      path: ['confirmPassword'],
      message: translate('auth.val.confirmMismatch'),
    })
}

export const registerSchema = createRegisterSchema(false)
export type RegisterValues = z.infer<typeof registerSchema>
