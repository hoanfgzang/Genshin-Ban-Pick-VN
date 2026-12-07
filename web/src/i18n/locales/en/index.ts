import type { TranslationDict } from '../vi'
import { enCommon } from './common'
import { enInventory } from './inventory'
import { enMatch } from './match'
import { enRules } from './rules'

export const en: TranslationDict = {
  ...enCommon,
  ...enInventory,
  ...enRules,
  ...enMatch,
}
