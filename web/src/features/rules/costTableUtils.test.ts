import { describe, expect, it } from 'vitest'
import { COST_CHARACTERS } from '@/domain/characters'
import { createDefaultRuleSetConfig } from '@/domain/ruleset'
import { WEAPONS_LIST } from '@/domain/weapons'
import { getCharacterName, getWeaponName } from '@/i18n'
import {
  COST_ELEMENT_ORDER,
  filterAndSortCharacters,
  filterAndSortWeapons,
} from './costTableUtils'

describe('features/rules/costTableUtils', () => {
  it('lọc theo hệ (đơn hệ, đa hệ, Khác) và tìm kiếm tiếng Việt không dấu', () => {
    const { costRules } = createDefaultRuleSetConfig()

    const pyroAndHydro = filterAndSortCharacters(COST_CHARACTERS, costRules, {
      query: '',
      elements: ['pyro', 'hydro'],
      rarity: null,
      onlyOverridden: false,
      onlyCustom: false,
      sort: 'default',
    })
    expect(pyroAndHydro.length).toBeGreaterThan(0)
    expect(pyroAndHydro.every((c) => c.element === 'pyro' || c.element === 'hydro')).toBe(true)

    const multiElement = filterAndSortCharacters(COST_CHARACTERS, costRules, {
      query: 'nha lu hanh',
      elements: [],
      rarity: null,
      onlyOverridden: false,
      onlyCustom: false,
      sort: 'name_asc',
    })
    expect(multiElement).toHaveLength(7)
    expect(multiElement.every((c) => c.slug.startsWith('traveler-'))).toBe(true)

    const noneElements = filterAndSortCharacters(COST_CHARACTERS, costRules, {
      query: '',
      elements: ['none'],
      rarity: null,
      onlyOverridden: false,
      onlyCustom: false,
      sort: 'default',
    })
    expect(noneElements.length).toBeGreaterThanOrEqual(2)
    expect(noneElements.every((c) => c.element === null)).toBe(true)
  })

  it('sắp xếp theo hệ đúng thứ tự Hỏa -> Thủy -> Lôi -> Băng -> Thảo -> Phong -> Nham -> Khác', () => {
    const { costRules } = createDefaultRuleSetConfig()
    const sorted = filterAndSortCharacters(COST_CHARACTERS, costRules, {
      query: '',
      elements: [],
      rarity: null,
      onlyOverridden: false,
      onlyCustom: false,
      sort: 'element',
    })

    const rank = (el: (typeof sorted)[number]['element']) =>
      el === null ? COST_ELEMENT_ORDER.length : COST_ELEMENT_ORDER.indexOf(el)

    for (let i = 1; i < sorted.length; i += 1) {
      const prevRank = rank(sorted[i - 1].element)
      const currRank = rank(sorted[i].element)
      expect(currRank).toBeGreaterThanOrEqual(prevRank)
      if (currRank === prevRank) {
        expect(
          getCharacterName(sorted[i - 1], 'vi').localeCompare(getCharacterName(sorted[i], 'vi'), 'vi'),
        ).toBeLessThanOrEqual(0)
      }
    }

    const firstByElement = sorted[0].element
    const lastByElement = sorted[sorted.length - 1].element
    expect(firstByElement).toBe('pyro')
    expect(lastByElement).toBeNull()
  })

  it('sắp xếp theo tên và lọc vũ khí có Custom Cost', () => {
    const { costRules } = createDefaultRuleSetConfig()
    const customRules = {
      ...costRules,
      weaponCustomCosts: {
        'favonius-warbow': [
          { id: 'wc-1', cost: 0.5, refinementSeconds: [0, 0, 0, 0, 0], note: 'Test' },
        ],
      },
    }

    const byName = filterAndSortWeapons(WEAPONS_LIST, customRules, {
      query: '',
      weaponType: null,
      rarity: null,
      onlyOverridden: false,
      onlyCustom: false,
      sort: 'name_asc',
    })
    for (let i = 1; i < byName.length; i += 1) {
      expect(
        getWeaponName(byName[i - 1], 'vi').localeCompare(getWeaponName(byName[i], 'vi'), 'vi'),
      ).toBeLessThanOrEqual(0)
    }

    const onlyCustom = filterAndSortWeapons(WEAPONS_LIST, customRules, {
      query: '',
      weaponType: null,
      rarity: null,
      onlyOverridden: false,
      onlyCustom: true,
      sort: 'default',
    })
    expect(onlyCustom.map((w) => w.slug)).toEqual(['favonius-warbow'])
  })

  it('tìm kiếm nhân vật và vũ khí bằng tiếng Hàn và sắp xếp theo locale ko', () => {
    const { costRules } = createDefaultRuleSetConfig()

    const koChar = filterAndSortCharacters(
      COST_CHARACTERS,
      costRules,
      {
        query: '푸리나',
        elements: [],
        rarity: null,
        onlyOverridden: false,
        onlyCustom: false,
        sort: 'name_asc',
      },
      'ko',
    )
    expect(koChar.map((c) => c.slug)).toEqual(['furina'])

    const koWeapon = filterAndSortWeapons(
      WEAPONS_LIST,
      costRules,
      {
        query: '아모스의 활',
        weaponType: null,
        rarity: null,
        onlyOverridden: false,
        onlyCustom: false,
        sort: 'name_asc',
      },
      'ko',
    )
    expect(koWeapon.map((w) => w.slug)).toEqual(['amos-bow'])
  })
})
