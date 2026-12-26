import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createDefaultRuleSetConfig } from '@/domain/ruleset'
import type { MatchState } from '@/services'
import { DraftSlotsBoard } from './DraftSlotsBoard'

function buildBoardState(): MatchState {
  const ruleset = createDefaultRuleSetConfig()
  return {
    code: 'BOARD1',
    status: 'drafting',
    rulesetId: 'rs-1',
    rulesetName: 'Luật test',
    ruleset,
    hostUserId: 'u-blue',
    sides: {
      blue: {
        player: { userId: 'u-blue', uid: '800000001', displayName: 'Player Blue', ownedCount: 20 },
        ready: true,
        ownedCharacters: {},
        bans: [],
        picks: [],
        totalCost: 0,
        costPenaltySeconds: 0,
        weaponRefinementSeconds: 0,
        overtimePenaltySeconds: 10,
        weaponsLocked: false,
        chambers: null,
        chamberDiffs: null,
        chamberTotalSeconds: null,
        finalScore: null,
        scoreSubmitted: false,
      },
      red: {
        player: { userId: 'u-red', uid: '800000002', displayName: 'Player Red', ownedCount: 20 },
        ready: true,
        ownedCharacters: {},
        bans: [],
        picks: [],
        totalCost: 0,
        costPenaltySeconds: 0,
        weaponRefinementSeconds: 0,
        overtimePenaltySeconds: 0,
        weaponsLocked: false,
        chambers: null,
        chamberDiffs: null,
        chamberTotalSeconds: null,
        finalScore: null,
        scoreSubmitted: false,
      },
    },
    currentStepIndex: 0,
    turnDeadlineAt: null,
    winnerSide: null,
    createdAt: '2026-11-24T00:00:00Z',
    finishedAt: null,
  }
}

describe('features/match/DraftSlotsBoard', () => {
  it('đặt bảng Cost/Mốc xuống dưới các ô Ban/Pick để khu vực Ban/Pick rộng hơn', () => {
    const { container } = render(
      <DraftSlotsBoard state={buildBoardState()} canEditWeaponsForSide={() => false} />,
    )

    const blueStats = container.querySelector('[data-side-stats="blue"]')
    const redStats = container.querySelector('[data-side-stats="red"]')
    const blueSlots = container.querySelector('[data-side-slots="blue"]')
    const redSlots = container.querySelector('[data-side-slots="red"]')

    expect(blueStats).not.toBeNull()
    expect(redStats).not.toBeNull()
    expect(blueSlots).not.toBeNull()
    expect(redSlots).not.toBeNull()

    expect(blueStats?.className).toContain('order-2')
    expect(blueSlots?.className).toContain('order-1')
    expect(redStats?.className).toContain('order-2')
    expect(redSlots?.className).toContain('order-1')
  })

  it('hiển thị level, tổng cost (NV + VK) và thời gian cộng thêm khi ô Pick có vũ khí, dùng avatar cho cả Pick và Ban', () => {
    const state = buildBoardState()
    state.status = 'weapon_phase'
    state.sides.blue.ownedCharacters = {
      furina: { slug: 'furina', constellation: 1, level: 95 },
      bennett: { slug: 'bennett', constellation: 6, level: 90 },
    }
    state.sides.blue.bans = ['bennett']
    state.sides.blue.picks = [
      {
        slot: 0,
        characterSlug: 'furina',
        constellation: 1,
        level: 95,
        characterCost: 2,
        weaponSlug: 'aqua-simulacra',
        refinement: 1,
        weaponCost: 1.5,
        weaponRefinementSeconds: 10,
        totalSlotCost: 3.5,
      },
    ]

    const { container } = render(
      <DraftSlotsBoard state={state} canEditWeaponsForSide={() => false} />,
    )

    const levelBadge = container.querySelector('[data-slot-level]')
    const costBadge = container.querySelector('[data-slot-cost]')
    const extraBadge = container.querySelector('[data-slot-extra]')
    const pickImg = container.querySelector('img[alt="Furina"]')
    const banImg = container.querySelector('img[alt="Bennett"]')

    expect(levelBadge?.textContent).toBe('Lv95')
    expect(costBadge?.textContent?.startsWith('3.5')).toBe(true)
    expect(extraBadge?.textContent).toBe('+10s')
    expect(pickImg?.getAttribute('src')).toContain('/characters/')
    expect(pickImg?.getAttribute('src')).not.toContain('/character_cards/')
    expect(banImg?.getAttribute('src')).toContain('/characters/')
    expect(banImg?.getAttribute('src')).not.toContain('/character_cards/')
  })

  it('hiển thị cost nhân vật và ẩn thời gian cộng thêm khi ô Pick chưa gắn vũ khí', () => {
    const state = buildBoardState()
    state.status = 'weapon_phase'
    state.sides.blue.ownedCharacters = {
      furina: { slug: 'furina', constellation: 1, level: 90 },
    }
    state.sides.blue.picks = [
      {
        slot: 0,
        characterSlug: 'furina',
        constellation: 1,
        level: 90,
        characterCost: 2,
        weaponSlug: null,
        refinement: 1,
        weaponCost: 0,
        weaponRefinementSeconds: 0,
        totalSlotCost: 2,
      },
    ]

    const { container } = render(
      <DraftSlotsBoard state={state} canEditWeaponsForSide={() => false} />,
    )

    const levelBadge = container.querySelector('[data-slot-level]')
    const costBadge = container.querySelector('[data-slot-cost]')
    const extraBadge = container.querySelector('[data-slot-extra]')

    expect(levelBadge?.textContent).toBe('Lv90')
    expect(costBadge?.textContent?.startsWith('2')).toBe(true)
    expect(extraBadge).toBeNull()
  })

  it('ẩn cung mệnh, level và cost trên các thẻ Ban/Pick khi ở thể thức 3v3', () => {
    const state = buildBoardState()
    state.format = '3v3'
    state.status = 'weapon_phase'
    state.sides.blue.ownedCharacters = {
      furina: { slug: 'furina', constellation: 4, level: 95 },
      bennett: { slug: 'bennett', constellation: 6, level: 90 },
    }
    state.sides.blue.bans = ['bennett']
    state.sides.blue.picks = [
      {
        slot: 0,
        characterSlug: 'furina',
        constellation: 4,
        level: 95,
        characterCost: 2,
        weaponSlug: null,
        refinement: 1,
        weaponCost: 0,
        weaponRefinementSeconds: 0,
        totalSlotCost: 2,
      },
    ]

    const { container } = render(
      <DraftSlotsBoard state={state} canEditWeaponsForSide={() => false} />,
    )

    expect(container.querySelector('[data-slot-level]')).toBeNull()
    expect(container.querySelector('[data-slot-cost]')).toBeNull()
    expect(container.querySelector('[data-slot-extra]')).toBeNull()
    const blueSlots = container.querySelector('[data-side-slots="blue"]')
    expect(blueSlots?.textContent).toContain('Furina')
    expect(blueSlots?.textContent).toContain('Bennett')
    expect(blueSlots?.textContent).not.toMatch(/C4|C6|Lv95|Lv90/)
    const pickTooltip = blueSlots?.querySelector('[title*="Furina"]')?.getAttribute('title')
    expect(pickTooltip).toBe('PICK: Furina')
    const banTooltip = blueSlots?.querySelector('[title*="Bennett"]')?.getAttribute('title')
    expect(banTooltip).toBe('BAN: Bennett')
  })
})
