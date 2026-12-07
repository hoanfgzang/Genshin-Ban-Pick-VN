export const SUPPORTED_LOCALES = ['vi', 'en', 'ko'] as const
export type Locale = (typeof SUPPORTED_LOCALES)[number]

export interface LocaleOption {
  code: Locale
  shortLabel: string
  nativeName: string
  intlLocale: string
}

export const LOCALE_OPTIONS: readonly LocaleOption[] = [
  { code: 'vi', shortLabel: 'VI', nativeName: 'Tiếng Việt', intlLocale: 'vi-VN' },
  { code: 'en', shortLabel: 'EN', nativeName: 'English', intlLocale: 'en-US' },
  { code: 'ko', shortLabel: 'KO', nativeName: '한국어', intlLocale: 'ko-KR' },
] as const

export type TranslationParams = Record<string, string | number | boolean | null | undefined>

export function isSupportedLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value)
}

export function getIntlLocale(locale: Locale): string {
  return LOCALE_OPTIONS.find((opt) => opt.code === locale)?.intlLocale ?? 'en-US'
}
