import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefault3v3RuleSetConfig } from '@/domain/ruleset'
import type { MatchState } from '@/services'
import { Team3v3RosterGrid } from './Team3v3RosterGrid'

function dispatchPointer(
  el: Element,
  type: string,
  options: { pointerType: string; clientX?: number; clientY?: number },
) {
  const evt = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(evt, 'pointerType', { value: options.pointerType })
  Object.defineProperty(evt, 'clientX', { value: options.clientX ?? 0 })
  Object.defineProperty(evt, 'clientY', { value: options.clientY ?? 0 })
  fireEvent(el, evt)
}

function build3v3State(): MatchState {
  const ruleset = createDefault3v3RuleSetConfig()
  return {
    code: 'R3V301',
    format: '3v3',
    status: 'drafting',
    rulesetId: 'rs-3v3',
    rulesetName: '3v3 BETA',
    ruleset,
    hostUserId: 'b0',
    sides: {
      blue: {
        player: { userId: 'b0', uid: '800000001', displayName: 'Cap Blue', ownedCount: 2 },
        members: [
          {
            slotIndex: 0,
            player: { userId: 'b0', uid: '800000001', displayName: 'Cap Blue', ownedCount: 2 },
            ready: true,
            ownedCharacters: { furina: { slug: 'furina', constellation: 2, level: 90 } },
          },
          {
            slotIndex: 1,
            player: { userId: 'b1', uid: '800000002', displayName: 'Blue Two', ownedCount: 1 },
            ready: true,
            ownedCharacters: { furina: { slug: 'furina', constellation: 0, level: 90 } },
          },
          {
            slotIndex: 2,
            player: { userId: 'b2', uid: '800000003', displayName: 'Blue Three', ownedCount: 0 },
            ready: true,
            ownedCharacters: {},
          },
        ],
        ready: true,
        ownedCharacters: { furina: { slug: 'furina', constellation: 2, level: 90 } },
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
      red: {
        player: { userId: 'r0', uid: '800000004', displayName: 'Cap Red', ownedCount: 0 },
        members: [],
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
    createdAt: '2026-12-27T00:00:00Z',
    finishedAt: null,
  }
}

describe('features/match/Team3v3RosterGrid', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('chỉ hiển thị avatar + tên trên thẻ nhân vật và hiện popover cung mệnh đồng đội khi rê chuột', () => {
    const { container, queryByRole } = render(
      <Team3v3RosterGrid
        state={build3v3State()}
        mySide="blue"
        isCaptain
        selectedSlug={null}
        onSelectCharacter={() => {}}
        onDoubleClickCharacter={() => {}}
        onRequestTravelerElement={() => {}}
      />,
    )

    const furinaImg = container.querySelector('img[alt="Furina"]')
    expect(furinaImg).not.toBeNull()
    const furinaBtn = furinaImg?.closest('button')
    expect(furinaBtn).not.toBeNull()

    // Chỉ còn tên nhân vật, không còn badge cost / dots / title tooltip dài
    expect(furinaBtn?.textContent).toBe('Furina')
    expect(furinaBtn?.getAttribute('title')).toBeNull()
    expect(queryByRole('tooltip')).toBeNull()

    // Hover bằng chuột -> hiện popover cung mệnh + Cost của P1/P2/P3
    dispatchPointer(furinaBtn!, 'pointerover', { pointerType: 'mouse' })
    const popover = container.querySelector('[data-teammate-ownership-popover]')
    expect(popover).not.toBeNull()
    expect(popover?.textContent).toContain('P1')
    expect(popover?.textContent).toContain('C2')
    expect(popover?.textContent).toContain('3 cost')
    expect(popover?.textContent).toContain('P2')
    expect(popover?.textContent).toContain('C0')
    expect(popover?.textContent).toContain('1 cost')
    expect(popover?.textContent).toContain('P3')

    // Rời chuột -> đóng popover
    dispatchPointer(furinaBtn!, 'pointerout', { pointerType: 'mouse' })
    expect(container.querySelector('[data-teammate-ownership-popover]')).toBeNull()
  })

  it('nhấn giữ 380ms trên cảm ứng hiện popover và không kích hoạt chọn nhân vật', () => {
    const onSelect = vi.fn()
    const { container } = render(
      <Team3v3RosterGrid
        state={build3v3State()}
        mySide="blue"
        isCaptain
        selectedSlug={null}
        onSelectCharacter={onSelect}
        onDoubleClickCharacter={() => {}}
        onRequestTravelerElement={() => {}}
      />,
    )

    const furinaBtn = container.querySelector('img[alt="Furina"]')?.closest('button')
    expect(furinaBtn).not.toBeNull()

    dispatchPointer(furinaBtn!, 'pointerdown', {
      pointerType: 'touch',
      clientX: 100,
      clientY: 100,
    })

    act(() => {
      vi.advanceTimersByTime(390)
    })

    expect(container.querySelector('[data-teammate-ownership-popover]')).not.toBeNull()

    dispatchPointer(furinaBtn!, 'pointerup', { pointerType: 'touch' })
    fireEvent.click(furinaBtn!)
    expect(onSelect).not.toHaveBeenCalled()
  })
})
