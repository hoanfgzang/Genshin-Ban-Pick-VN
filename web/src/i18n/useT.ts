import { t as translate, useI18nStore } from './store'
import type { TranslationKey } from './locales/vi'
import { getIntlLocale, type Locale, type TranslationParams } from './types'

export type TranslateFn = (key: TranslationKey, params?: TranslationParams) => string

export interface UseTResult {
  locale: Locale
  setLocale: (locale: Locale) => void
  intlLocale: string
  t: TranslateFn
}

export function useT(): UseTResult {
  const locale = useI18nStore((s) => s.locale)
  const setLocale = useI18nStore((s) => s.setLocale)

  const t: TranslateFn = (key, params) => translate(key, params, locale)

  return {
    locale,
    setLocale,
    intlLocale: getIntlLocale(locale),
    t,
  }
}
