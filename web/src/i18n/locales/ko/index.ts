import type { TranslationDict } from '../vi'
import { koCommon } from './common'
import { koInventory } from './inventory'
import { koMatch } from './match'
import { koRules } from './rules'

export const ko: TranslationDict = {
  ...koCommon,
  ...koInventory,
  ...koRules,
  ...koMatch,
}
