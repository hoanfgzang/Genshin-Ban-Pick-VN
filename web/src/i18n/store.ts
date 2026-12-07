import { create } from 'zustand'
import { readJSON, writeJSON } from '@/lib/storage'
import { en } from './locales/en'
import { ko } from './locales/ko'
import { vi, type TranslationDict, type TranslationKey } from './locales/vi'
import {
  getIntlLocale,
  isSupportedLocale,
  type Locale,
  type TranslationParams,
} from './types'

const LOCALE_STORAGE_KEY = 'locale'

export const DICTIONARIES: Record<Locale, TranslationDict> = {
  vi,
  en,
  ko,
}

export function detectBrowserLocale(
  languages?: readonly string[],
  fallbackLanguage?: string,
): Locale {
  const candidates: string[] = []
  if (languages && languages.length > 0) {
    candidates.push(...languages)
  } else if (typeof navigator !== 'undefined') {
    if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
      candidates.push(...navigator.languages)
    }
    if (navigator.language) {
      candidates.push(navigator.language)
    }
  }
  if (fallbackLanguage) {
    candidates.push(fallbackLanguage)
  }

  for (const raw of candidates) {
    const normalized = raw.trim().toLowerCase()
    if (!normalized) continue
    if (normalized === 'vi' || normalized.startsWith('vi-')) return 'vi'
    if (normalized === 'ko' || normalized.startsWith('ko-')) return 'ko'
    if (normalized === 'en' || normalized.startsWith('en-')) return 'en'
  }
  return 'en'
}

export function resolveInitialLocale(): Locale {
  const stored = readJSON<unknown>(LOCALE_STORAGE_KEY, null, 'local')
  if (isSupportedLocale(stored)) {
    return stored
  }
  return detectBrowserLocale()
}

export function syncDocumentLang(locale: Locale): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = locale
  }
}

export function formatTemplate(template: string, params?: TranslationParams): string {
  if (!params) return template
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const val = params[key]
    return val === null || val === undefined ? '' : String(val)
  })
}

interface I18nState {
  locale: Locale
  setLocale: (locale: Locale) => void
}

export const useI18nStore = create<I18nState>()((set) => ({
  locale: resolveInitialLocale(),
  setLocale(locale) {
    writeJSON(LOCALE_STORAGE_KEY, locale, 'local')
    syncDocumentLang(locale)
    set({ locale })
  },
}))

export function initLocaleDocumentLang(): void {
  syncDocumentLang(useI18nStore.getState().locale)
}

export function getCurrentLocale(): Locale {
  return useI18nStore.getState().locale
}

export function t(
  key: TranslationKey,
  params?: TranslationParams,
  localeOverride?: Locale,
): string {
  const locale = localeOverride ?? useI18nStore.getState().locale
  const dict = DICTIONARIES[locale] ?? DICTIONARIES.en
  const template = dict[key] ?? DICTIONARIES.vi[key] ?? key
  return formatTemplate(template, params)
}

export function hasTranslationKey(key: string): key is TranslationKey {
  return Object.prototype.hasOwnProperty.call(vi, key)
}

export function formatDate(iso: string, localeOverride?: Locale): string {
  const locale = localeOverride ?? getCurrentLocale()
  return new Date(iso).toLocaleDateString(getIntlLocale(locale))
}

export function formatTime(iso: string, localeOverride?: Locale): string {
  const locale = localeOverride ?? getCurrentLocale()
  return new Date(iso).toLocaleTimeString(getIntlLocale(locale))
}

export function formatDateTime(iso: string, localeOverride?: Locale): string {
  const locale = localeOverride ?? getCurrentLocale()
  return new Date(iso).toLocaleString(getIntlLocale(locale))
}
