import { viCommon } from './common'
import { viInventory } from './inventory'
import { viMatch } from './match'
import { viRules } from './rules'

export const vi = {
  ...viCommon,
  ...viInventory,
  ...viRules,
  ...viMatch,
} as const

export type TranslationKey = keyof typeof vi
export type TranslationDict = Record<TranslationKey, string>
