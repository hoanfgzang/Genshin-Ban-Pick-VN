import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createDefaultRuleSetConfig } from '@/domain/ruleset'
import type { MatchState } from '@/services'
import { CostCheckerDialog } from './CostCheckerDialog'

function buildMatchState(): MatchState {
  const ruleset = createDefaultRuleSetConfig()
  ruleset.costRules.weaponCustomCosts = {
    'crimson-moon-s-semblance': [
      {
        id: 'sig-arle',
        mode: 'signature',
        characterSlug: 'arlecchino',
        cost: 0.5,
        constellationCosts: [0.5, 1, 2, 3, 4, 5, 6],
        refinementSeconds: [0, 5, 10, 15, 20],
        note: 'Trấn Arlecchino',
      },
    ],
  }
  return {
    code: 'COST01',
    format: '3v3',
    status: 'drafting',
    rulesetId: 'rs-1',
    rulesetName: 'Standard',
    ruleset,
    hostUserId: 'b0',
    sides: {
      blue: {
        player: { userId: 'b0', uid: '800000001', displayName: 'Cap Blue', ownedCount: 1 },
        members: [
          {
            slotIndex: 0,
            player: { userId: 'b0', uid: '800000001', displayName: 'Cap Blue', ownedCount: 1 },
            ready: true,
            ownedCharacters: {
              arlecchino: { slug: 'arlecchino', constellation: 2, level: 100 },
            },
          },
          {
            slotIndex: 1,
            player: { userId: 'b1', uid: '800000002', displayName: 'Blue P2', ownedCount: 1 },
            ready: true,
            ownedCharacters: {
              furina: { slug: 'furina', constellation: 1, level: 90 },
            },
          },
          {
            slotIndex: 2,
            player: { userId: 'b2', uid: '800000003', displayName: 'Blue P3', ownedCount: 0 },
            ready: true,
            ownedCharacters: {},
          },
        ],
        ready: true,
        ownedCharacters: {
          arlecchino: { slug: 'arlecchino', constellation: 2, level: 100 },
        },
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
        player: null,
        members: [],
        ready: false,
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
    createdAt: '2026-12-29T00:00:00Z',
    finishedAt: null,
  }
}

describe('features/cost/CostCheckerDialog', () => {
  it('displays player inventory Cost and pushes character into simulator with signature weapon auto-lock', () => {
    render(
      <CostCheckerDialog
        mode="match"
        open
        onOpenChange={() => {}}
        state={buildMatchState()}
        mySide="blue"
        myMemberIndex={0}
      />,
    )

    expect(screen.getByText('Check Cost · Phòng COST01')).toBeInTheDocument()
    expect(screen.getByText('Arlecchino')).toBeInTheDocument()
    expect(screen.getByText('Lv100 | C2')).toBeInTheDocument()

    // Add Arlecchino C2 to simulator
    fireEvent.click(screen.getByRole('button', { name: '+ Giả lập' }))

    // Character cost for C2 default 5-star = 3, 3v3 flat 5s/cost = +15s
    expect(screen.getAllByText('3').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('+15s').length).toBeGreaterThanOrEqual(2)

    // Switch weapon to signature weapon -> auto-applies signature C2 cost (2) -> total cost 5 -> +25s
    const weaponSelect = screen.getByLabelText('Vũ khí')
    fireEvent.change(weaponSelect, { target: { value: 'crimson-moon-s-semblance' } })
    expect(screen.getByText(/Trấn · C2: 2/)).toBeInTheDocument()
    expect(screen.getAllByText('+25s').length).toBeGreaterThanOrEqual(2)
  })
})
