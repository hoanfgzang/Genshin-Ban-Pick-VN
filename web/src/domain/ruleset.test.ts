import { describe, expect, it } from 'vitest'
import {
  createDefault3v3DraftSteps,
  createDefault3v3RuleSetConfig,
  createDefault3v3TimerConfig,
  createDefaultRuleSetConfig,
  getEffective3v3Timers,
} from './ruleset'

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

  it('uses flat 1 cost = 5s with no milestones and dedicated 3v3 default timers', () => {
    const cfg = createDefault3v3RuleSetConfig()
    expect(cfg.draftSteps).toHaveLength(50)
    expect(cfg.costRules.milestones).toEqual([])
    expect(cfg.costRules.baseSecondsPerCost).toBe(5)
    expect(cfg.banSeconds).toBe(120)
    expect(cfg.pickSeconds).toBe(150)
    expect(cfg.useReserveTime).toBe(true)
    expect(cfg.reserveTimeSeconds).toBe(400)
    expect(cfg.maxOvertimeSeconds).toBe(900)
    expect(cfg.weaponPhaseSeconds).toBe(900)
    expect(cfg.enableSupachai).toBe(false)
  })

  it('falls back to default 3v3 timers for legacy configs missing team3v3Timers', () => {
    const legacy = createDefaultRuleSetConfig()
    delete legacy.team3v3Timers
    expect(getEffective3v3Timers(legacy)).toEqual(createDefault3v3TimerConfig())
  })
})
