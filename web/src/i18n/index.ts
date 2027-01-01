export {
  getAllCharacterSearchNames,
  getAllWeaponSearchNames,
  getCharacterName,
  getElementLabel,
  getTieBreakOptions,
  getWeaponName,
  getWeaponTypeLabel,
  matchesCharacterQuery,
  matchesWeaponQuery,
  normalizeSearchText,
} from './catalog'
export { formatErrorDisplay, translateError, translateNotice, type WsNoticePayload } from './errors'
export type { TranslationDict, TranslationKey } from './locales/vi'
export {
  DICTIONARIES,
  detectBrowserLocale,
  formatDate,
  formatDateTime,
  formatTemplate,
  formatTime,
  getCurrentLocale,
  hasTranslationKey,
  initLocaleDocumentLang,
  resolveInitialLocale,
  syncDocumentLang,
  t,
  useI18nStore,
} from './store'
export {
  getIntlLocale,
  isSupportedLocale,
  LOCALE_OPTIONS,
  SUPPORTED_LOCALES,
  type Locale,
  type LocaleOption,
  type TranslationParams,
} from './types'
export { useT, type TranslateFn, type UseTResult } from './useT'
