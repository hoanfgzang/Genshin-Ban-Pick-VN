import { describe, expect, it } from 'vitest'
import { CHARACTERS, COST_CHARACTERS } from '@/domain/characters'
import { createDefaultRuleSetConfig } from '@/domain/ruleset'
import { WEAPONS_LIST } from '@/domain/weapons'
import {
  exportCharacterCostCsv,
  exportWeaponCostCsv,
  parseCharacterCostCsv,
  parseWeaponCostCsv,
} from './costCsv'

describe('features/rules/costCsv', () => {
  it('xuất và nhập CSV nhân vật gồm cả override và Custom Cost kèm ghi chú', () => {
    const { costRules } = createDefaultRuleSetConfig()
    const initialRules = {
      ...costRules,
      characterOverrides: {
        bennett: [0, 0, 0, 0, 0, 0.5, 1],
      },
      characterCustomCosts: {
        bennett: [
          {
            id: 'cc-1',
            costs: [0.5, 0.5, 0.5, 0.5, 0.5, 1, 1.5],
            note: 'Đi cùng Mavuika Melt',
          },
        ],
      },
    }

    const csv = exportCharacterCostCsv(CHARACTERS.slice(0, 15), initialRules)
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('slug,name,rarity,element,type,c0,c1,c2,c3,c4,c5,c6,note')

    const parsed = parseCharacterCostCsv(csv, createDefaultRuleSetConfig().costRules)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    // Bảng gốc trùng mặc định không tạo override thừa, chỉ giữ lại bennett nếu bennett có trong slice hoặc tự test
    const bennettOnlyCsv = exportCharacterCostCsv(
      CHARACTERS.filter((c) => c.slug === 'bennett' || c.slug === 'jean'),
      initialRules,
    )
    const parsedSubset = parseCharacterCostCsv(bennettOnlyCsv, createDefaultRuleSetConfig().costRules)
    expect(parsedSubset.ok).toBe(true)
    if (!parsedSubset.ok) return
    expect(parsedSubset.nextOverrides.bennett).toEqual([0, 0, 0, 0, 0, 0.5, 1])
    expect(parsedSubset.nextOverrides.jean).toBeUndefined()
    expect(parsedSubset.nextCustomCosts.bennett).toEqual([
      {
        id: 'cc-1',
        costs: [0.5, 0.5, 0.5, 0.5, 0.5, 1, 1.5],
        note: 'Đi cùng Mavuika Melt',
      },
    ])
    expect(parsedSubset.stats.customEntries).toBe(1)
  })

  it('hỗ trợ dấu chấm phẩy từ Excel VN, khớp theo tên và báo lỗi khi thiếu ghi chú custom', () => {
    const { costRules } = createDefaultRuleSetConfig()
    const semicolonCsv = [
      'slug;name;type;c0;c1;c2;c3;c4;c5;c6;note',
      ';Bennett;base;0;0;0;0;0;0,5;0,5;',
      'bennett;Bennett;custom;1;1;1;1;1;1,5;2;Team Pyro',
      'unknown-slug;Nhân vật lạ;base;0;0;0;0;0;0;0;',
    ].join('\n')

    const parsed = parseCharacterCostCsv(semicolonCsv, costRules)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.nextOverrides.bennett).toEqual([0, 0, 0, 0, 0, 0.5, 0.5])
    expect(parsed.nextCustomCosts.bennett?.[0]?.costs).toEqual([1, 1, 1, 1, 1, 1.5, 2])
    expect(parsed.nextCustomCosts.bennett?.[0]?.note).toBe('Team Pyro')
    expect(parsed.stats.unknownRows).toEqual(['unknown-slug'])

    const missingNoteCsv = [
      'slug,type,c0,c1,c2,c3,c4,c5,c6,note',
      'bennett,custom,1,1,1,1,1,1,1,',
    ].join('\n')
    const errRes = parseCharacterCostCsv(missingNoteCsv, costRules)
    expect(errRes.ok).toBe(false)
  })

  it('xuất và nhập CSV vũ khí gồm cả Cost, R1–R5 và Custom Cost', () => {
    const { costRules } = createDefaultRuleSetConfig()
    const withWeaponCustom = {
      ...costRules,
      weaponCostOverrides: { 'favonius-warbow': 0.5 },
      weaponRefinementOverrides: { 'amos-bow': [0, 10, 20, 30, 40] },
      weaponCustomCosts: {
        'favonius-warbow': [
          {
            id: 'wc-1',
            cost: 1,
            refinementSeconds: [0, 2, 4, 6, 8],
            note: 'Cầm cho Yelan',
          },
        ],
      },
    }

    const subset = WEAPONS_LIST.filter(
      (w) => w.slug === 'favonius-warbow' || w.slug === 'amos-bow',
    )
    const csv = exportWeaponCostCsv(subset, withWeaponCustom)
    expect(csv.startsWith('\uFEFF')).toBe(true)

    const parsed = parseWeaponCostCsv(csv, createDefaultRuleSetConfig().costRules)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.nextCostOverrides['favonius-warbow']).toBe(0.5)
    expect(parsed.nextRefOverrides['amos-bow']).toEqual([0, 10, 20, 30, 40])
    expect(parsed.nextCustomCosts['favonius-warbow']).toEqual([
      {
        id: 'wc-1',
        mode: 'other',
        cost: 1,
        refinementSeconds: [0, 2, 4, 6, 8],
        note: 'Cầm cho Yelan',
      },
    ])
  })

  it('xuất và nhập CSV vũ khí hỗ trợ Custom Cost Trấn theo C0–C6 và tương thích ngược CSV cũ', () => {
    const { costRules } = createDefaultRuleSetConfig()
    const withSignature = {
      ...costRules,
      weaponCostOverrides: { 'crimson-moon-s-semblance': 0.5 },
      weaponCustomCosts: {
        'crimson-moon-s-semblance': [
          {
            id: 'wc-1',
            mode: 'signature' as const,
            cost: 0.5,
            refinementSeconds: [0, 5, 10, 15, 20],
            note: 'Trấn Arlecchino',
            characterSlug: 'arlecchino',
            constellationCosts: [0.5, 1, 1, 1, 1, 1, 1],
          },
          {
            id: 'wc-2',
            mode: 'other' as const,
            cost: 0.75,
            refinementSeconds: [0, 2, 4, 6, 8],
            note: 'Điều kiện khác',
          },
        ],
      },
    }

    const subset = WEAPONS_LIST.filter((w) => w.slug === 'crimson-moon-s-semblance')
    const csv = exportWeaponCostCsv(subset, withSignature)
    expect(csv).toContain('characterSlug,c0,c1,c2,c3,c4,c5,c6')

    const parsed = parseWeaponCostCsv(csv, createDefaultRuleSetConfig().costRules)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.nextCostOverrides['crimson-moon-s-semblance']).toBe(0.5)
    expect(parsed.nextCustomCosts['crimson-moon-s-semblance']).toEqual([
      {
        id: 'wc-1',
        mode: 'signature',
        cost: 0.5,
        refinementSeconds: [0, 5, 10, 15, 20],
        note: 'Trấn Arlecchino',
        characterSlug: 'arlecchino',
        constellationCosts: [0.5, 1, 1, 1, 1, 1, 1],
      },
      {
        id: 'wc-2',
        mode: 'other',
        cost: 0.75,
        refinementSeconds: [0, 2, 4, 6, 8],
        note: 'Điều kiện khác',
      },
    ])

    // Tương thích ngược CSV định dạng cũ (không có cột characterSlug/c0..c6)
    const legacyCsv = [
      'slug,name,rarity,weaponType,type,cost,r1,r2,r3,r4,r5,note',
      'favonius-warbow,Cung Tây Phong,4★,Cung,base,0.5,0,0,0,0,0,',
      'favonius-warbow,Cung Tây Phong,4★,Cung,custom,1,0,2,4,6,8,Cầm cho Yelan',
    ].join('\n')
    const legacyParsed = parseWeaponCostCsv(legacyCsv, createDefaultRuleSetConfig().costRules)
    expect(legacyParsed.ok).toBe(true)
    if (!legacyParsed.ok) return
    expect(legacyParsed.nextCustomCosts['favonius-warbow']?.[0]?.mode).toBe('other')

    // Dòng signature tự sinh note nếu để trống và báo lỗi khi sai loại vũ khí
    const autoNoteCsv = [
      'slug,type,cost,r1,r2,r3,r4,r5,note,characterSlug,c0,c1,c2,c3,c4,c5,c6',
      'crimson-moon-s-semblance,signature,,0,5,10,15,20,,arlecchino,0.5,1,1,1,1,1,1',
    ].join('\n')
    const autoParsed = parseWeaponCostCsv(autoNoteCsv, createDefaultRuleSetConfig().costRules)
    expect(autoParsed.ok).toBe(true)
    if (autoParsed.ok) {
      expect(autoParsed.nextCustomCosts['crimson-moon-s-semblance']?.[0]?.note).toBe(
        'Trấn Arlecchino',
      )
    }

    const wrongTypeCsv = [
      'slug,type,cost,r1,r2,r3,r4,r5,note,characterSlug,c0,c1,c2,c3,c4,c5,c6',
      'crimson-moon-s-semblance,signature,,0,5,10,15,20,,furina,0.5,1,1,1,1,1,1',
    ].join('\n')
    expect(parseWeaponCostCsv(wrongTypeCsv, createDefaultRuleSetConfig().costRules).ok).toBe(false)
  })

  it('xuất và nhập CSV hỗ trợ 7 biến thể Nhà Lữ Hành theo 7 hệ', () => {
    const { costRules } = createDefaultRuleSetConfig()
    const withTraveler = {
      ...costRules,
      characterOverrides: {
        'traveler-pyro': [1, 1, 1, 1.5, 1.5, 2, 3],
        'traveler-dendro': [0, 0, 0, 0, 0, 0.5, 1],
      },
    }
    const travelers = COST_CHARACTERS.filter((c) => c.slug.startsWith('traveler-'))
    expect(travelers).toHaveLength(7)

    const csv = exportCharacterCostCsv(travelers, withTraveler)
    const parsed = parseCharacterCostCsv(csv, createDefaultRuleSetConfig().costRules)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.nextOverrides['traveler-pyro']).toEqual([1, 1, 1, 1.5, 1.5, 2, 3])
    expect(parsed.nextOverrides['traveler-dendro']).toEqual([0, 0, 0, 0, 0, 0.5, 1])
    expect(parsed.stats.matchedCharacters).toBe(7)
  })

  it('nhập CSV khớp theo tên tiếng Hàn / tiếng Anh và xuất CSV tên theo locale', () => {
    const { costRules } = createDefaultRuleSetConfig()
    const koCharCsv = [
      'slug,name,type,c0,c1,c2,c3,c4,c5,c6,note',
      ',푸리나,base,1,2,3,3,4,5,6,',
    ].join('\n')
    const parsedChar = parseCharacterCostCsv(koCharCsv, costRules)
    expect(parsedChar.ok).toBe(true)
    if (parsedChar.ok) {
      expect(parsedChar.nextOverrides.furina).toEqual([1, 2, 3, 3, 4, 5, 6])
    }

    const koWeaponCsv = [
      'slug,name,type,cost,r1,r2,r3,r4,r5,note',
      ',아모스의 활,base,1.5,0,10,20,30,40,',
    ].join('\n')
    const parsedWeapon = parseWeaponCostCsv(koWeaponCsv, costRules)
    expect(parsedWeapon.ok).toBe(true)
    if (parsedWeapon.ok) {
      expect(parsedWeapon.nextCostOverrides['amos-bow']).toBe(1.5)
      expect(parsedWeapon.nextRefOverrides['amos-bow']).toEqual([0, 10, 20, 30, 40])
    }
  })
})
