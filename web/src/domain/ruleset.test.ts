import { describe, expect, it } from 'vitest'
import { createDefault3v3DraftSteps, createDefault3v3RuleSetConfig } from './ruleset'

describe('3v3 BETA ruleset defaults', () => {
  it('generates 50 Snake Draft steps (1 Ban + 24 Pick per team)', () => {
    const steps = createDefault3v3DraftSteps()
    expect(steps).toHaveLength(50)
    expect(steps[0]).toMatchObject({ step: 1, side: 'blue', action: 'ban' })
    expect(steps[1]).toMatchObject({ step: 2, side: 'red', action: 'ban' })
    expect(steps[2]).toMatchObject({ step: 3, side: 'blue', action: 'pick' })
    expect(steps[3]).toMatchObject({ step: 4, side: 'red', action: 'pick' })
    expect(steps[4]).toMatchObject({ step: 5, side: 'red', action: 'pick' })
    expect(steps[49]).toMatchObject({ step: 50, side: 'blue', action: 'pick' })

    const bluePicks = steps.filter((s) => s.side === 'blue' && s.action === 'pick').length
    const redPicks = steps.filter((s) => s.side === 'red' && s.action === 'pick').length
    expect(bluePicks).toBe(24)
    expect(redPicks).toBe(24)
  })

  it('uses flat 1 cost = 5s with no milestones and 240s weapon phase', () => {
    const cfg = createDefault3v3RuleSetConfig()
    expect(cfg.draftSteps).toHaveLength(50)
    expect(cfg.costRules.milestones).toEqual([])
    expect(cfg.costRules.baseSecondsPerCost).toBe(5)
    expect(cfg.weaponPhaseSeconds).toBe(240)
    expect(cfg.enableSupachai).toBe(false)
  })
})
