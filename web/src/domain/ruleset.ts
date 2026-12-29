export type MatchSide = 'blue' | 'red'
export type DraftActionType = 'ban' | 'pick'
export type TieBreakRule = 'none' | 'lower_cost' | 'fewer_4star' | 'lower_cost_then_fewer_4star'

export const TIE_BREAK_OPTIONS: ReadonlyArray<{
  value: TieBreakRule
  label: string
  description: string
}> = [
  {
    value: 'none',
    label: 'Không xét phụ (Mặc định)',
    description: 'Nếu tổng điểm giây bằng nhau thì kết quả ván là Hòa.',
  },
  {
    value: 'lower_cost',
    label: 'Ưu tiên tổng Cost thấp hơn',
    description: 'Khi bằng tổng điểm giây, bên có tổng Cost (nhân vật + vũ khí) ít hơn sẽ thắng.',
  },
  {
    value: 'fewer_4star',
    label: 'Ưu tiên ít nhân vật 4★ hơn',
    description: 'Khi bằng tổng điểm giây, bên pick ít nhân vật 4★ hơn sẽ thắng.',
  },
  {
    value: 'lower_cost_then_fewer_4star',
    label: 'Cost thấp hơn → Ít nhân vật 4★ hơn',
    description: 'Xét tổng Cost thấp hơn trước; nếu Cost vẫn bằng nhau thì xét bên ít nhân vật 4★ hơn.',
  },
]

export interface DraftStep {
  step: number
  side: MatchSide
  action: DraftActionType
  seconds?: number | null
}

export interface DraftPhase {
  phaseNumber: number
  steps: DraftStep[]
  bans: DraftStep[]
  picks: DraftStep[]
  blueBans: number
  redBans: number
  bluePicks: number
  redPicks: number
}

export function splitDraftIntoPhases(steps: readonly DraftStep[]): DraftPhase[] {
  const phases: DraftPhase[] = []
  for (const s of steps) {
    if (phases.length === 0 || (s.action === 'ban' && phases[phases.length - 1].picks.length > 0)) {
      phases.push({
        phaseNumber: phases.length + 1,
        steps: [],
        bans: [],
        picks: [],
        blueBans: 0,
        redBans: 0,
        bluePicks: 0,
        redPicks: 0,
      })
    }
    const current = phases[phases.length - 1]
    current.steps.push(s)
    if (s.action === 'ban') {
      current.bans.push(s)
      if (s.side === 'blue') current.blueBans += 1
      else current.redBans += 1
    } else {
      current.picks.push(s)
      if (s.side === 'blue') current.bluePicks += 1
      else current.redPicks += 1
    }
  }
  return phases
}

export interface InvalidDraftPhase {
  phaseNumber: number
  blueBans: number
  redBans: number
}

export function findInvalidDraftPhases(steps: readonly DraftStep[]): InvalidDraftPhase[] {
  const invalid: InvalidDraftPhase[] = []
  for (const phase of splitDraftIntoPhases(steps)) {
    if (phase.blueBans !== phase.redBans) {
      invalid.push({
        phaseNumber: phase.phaseNumber,
        blueBans: phase.blueBans,
        redBans: phase.redBans,
      })
    }
  }
  return invalid
}

export function validateDraftPhases(steps: readonly DraftStep[]): string[] {
  return findInvalidDraftPhases(steps).map(
    (phase) =>
      `Phase ${phase.phaseNumber}: số lượt Ban của đội Xanh (${phase.blueBans}) và đội Đỏ (${phase.redBans}) phải bằng nhau.`,
  )
}

export interface CostMilestone {
  minCost: number
  maxCost: number | null
  secondsPerCost: number
  bonusSeconds: number
}

export interface CharacterCustomCost {
  id: string
  costs: number[]
  note: string
}

export type WeaponCustomCostMode = 'other' | 'signature'

export interface WeaponCustomCost {
  id: string
  mode?: WeaponCustomCostMode
  cost: number
  refinementSeconds: number[]
  note: string
  characterSlug?: string | null
  constellationCosts?: number[] | null
}

export interface CostRules {
  defaultChar5Costs: number[]
  defaultChar4Costs: number[]
  defaultWeapon5Cost: number
  defaultWeapon4Cost: number
  defaultWeapon5RefinementSeconds: number[]
  defaultWeapon4RefinementSeconds: number[]
  characterOverrides: Record<string, number[]>
  characterCustomCosts?: Record<string, CharacterCustomCost[]>
  weaponCostOverrides: Record<string, number>
  weaponRefinementOverrides: Record<string, number[]>
  weaponCustomCosts?: Record<string, WeaponCustomCost[]>
  baseSecondsPerCost: number
  milestones: CostMilestone[]
  draftBonusSecondsPerCost: number
}

export interface Team3v3TimerConfig {
  banSeconds: number
  pickSeconds: number
  useReserveTime: boolean
  reserveTimeSeconds: number
  maxOvertimeSeconds: number
  weaponPhaseSeconds: number
}

export function createDefault3v3TimerConfig(): Team3v3TimerConfig {
  return {
    banSeconds: 120,
    pickSeconds: 150,
    useReserveTime: true,
    reserveTimeSeconds: 400,
    maxOvertimeSeconds: 900,
    weaponPhaseSeconds: 900,
  }
}

export function getEffective3v3Timers(config: RuleSetConfig): Team3v3TimerConfig {
  const def = createDefault3v3TimerConfig()
  const raw = config.team3v3Timers
  if (!raw) return def
  return {
    banSeconds: raw.banSeconds ?? def.banSeconds,
    pickSeconds: raw.pickSeconds ?? def.pickSeconds,
    useReserveTime: raw.useReserveTime ?? def.useReserveTime,
    reserveTimeSeconds: raw.reserveTimeSeconds ?? def.reserveTimeSeconds,
    maxOvertimeSeconds: raw.maxOvertimeSeconds ?? def.maxOvertimeSeconds,
    weaponPhaseSeconds: raw.weaponPhaseSeconds ?? def.weaponPhaseSeconds,
  }
}

export interface RuleSetConfig {
  draftSteps: DraftStep[]
  allowDuplicatePick: boolean
  enableSignora?: boolean
  enableSupachai?: boolean
  tieBreakRule?: TieBreakRule
  perTurnSeconds: number
  banSeconds?: number
  pickSeconds?: number
  useReserveTime?: boolean
  reserveTimeSeconds?: number
  maxOvertimeSeconds?: number
  weaponPhaseSeconds: number
  team3v3Timers?: Team3v3TimerConfig
  chamberBaseSeconds: 600
  costRules: CostRules
}

export function getStepBaseSeconds(config: RuleSetConfig, step: DraftStep): number {
  if (typeof step.seconds === 'number' && Number.isFinite(step.seconds)) {
    return Math.max(0, Math.trunc(step.seconds))
  }
  if (step.action === 'ban') {
    return config.banSeconds ?? config.perTurnSeconds
  }
  return config.pickSeconds ?? config.perTurnSeconds
}

export interface RuleSet {
  id: string
  name: string
  description: string
  isActive: boolean
  isDefault: boolean
  config: RuleSetConfig
  updatedBy: string | null
  updatedAt: string
}

const DEFAULT_PATTERN: ReadonlyArray<readonly [MatchSide, DraftActionType]> = [
  ['blue', 'ban'],
  ['red', 'ban'],
  ['blue', 'ban'],
  ['red', 'ban'],
  ['blue', 'pick'],
  ['red', 'pick'],
  ['red', 'pick'],
  ['blue', 'pick'],
  ['blue', 'pick'],
  ['red', 'pick'],
  ['red', 'pick'],
  ['blue', 'pick'],
  ['blue', 'ban'],
  ['red', 'ban'],
  ['blue', 'pick'],
  ['red', 'pick'],
  ['red', 'pick'],
  ['blue', 'pick'],
  ['blue', 'pick'],
  ['red', 'pick'],
  ['red', 'pick'],
  ['blue', 'pick'],
]

export function createDefaultDraftSteps(): DraftStep[] {
  return DEFAULT_PATTERN.map(([side, action], idx) => ({
    step: idx + 1,
    side,
    action,
  }))
}

export function createDefault3v3DraftSteps(): DraftStep[] {
  const pattern: Array<readonly [MatchSide, DraftActionType]> = [
    ['blue', 'ban'],
    ['red', 'ban'],
    ['blue', 'pick'],
    ['red', 'pick'],
    ['red', 'pick'],
  ]
  for (let i = 0; i < 11; i += 1) {
    pattern.push(['blue', 'pick'], ['blue', 'pick'], ['red', 'pick'], ['red', 'pick'])
  }
  pattern.push(['blue', 'pick'])
  return pattern.map(([side, action], idx) => ({
    step: idx + 1,
    side,
    action,
  }))
}

export function createDefault3v3RuleSetConfig(): RuleSetConfig {
  const base = createDefaultRuleSetConfig()
  const t3 = createDefault3v3TimerConfig()
  return {
    ...base,
    draftSteps: createDefault3v3DraftSteps(),
    enableSupachai: false,
    banSeconds: t3.banSeconds,
    pickSeconds: t3.pickSeconds,
    perTurnSeconds: t3.pickSeconds,
    useReserveTime: t3.useReserveTime,
    reserveTimeSeconds: t3.reserveTimeSeconds,
    maxOvertimeSeconds: t3.maxOvertimeSeconds,
    weaponPhaseSeconds: t3.weaponPhaseSeconds,
    team3v3Timers: t3,
    costRules: {
      ...base.costRules,
      baseSecondsPerCost: 5,
      milestones: [],
    },
  }
}

export function createDefaultRuleSetConfig(): RuleSetConfig {
  return {
    draftSteps: createDefaultDraftSteps(),
    allowDuplicatePick: false,
    enableSignora: false,
    enableSupachai: false,
    tieBreakRule: 'none',
    perTurnSeconds: 45,
    banSeconds: 30,
    pickSeconds: 45,
    useReserveTime: true,
    reserveTimeSeconds: 120,
    maxOvertimeSeconds: 600,
    weaponPhaseSeconds: 90,
    team3v3Timers: createDefault3v3TimerConfig(),
    chamberBaseSeconds: 600,
    costRules: {
      defaultChar5Costs: [1, 2, 3, 4, 5, 6, 7],
      defaultChar4Costs: [0, 0, 0, 0, 0, 0, 0],
      defaultWeapon5Cost: 1,
      defaultWeapon4Cost: 0,
      defaultWeapon5RefinementSeconds: [0, 5, 10, 15, 20],
      defaultWeapon4RefinementSeconds: [0, 0, 0, 0, 0],
      characterOverrides: {},
      characterCustomCosts: {},
      weaponCostOverrides: {},
      weaponRefinementOverrides: {},
      weaponCustomCosts: {},
      baseSecondsPerCost: 5,
      milestones: [
        { minCost: 0, maxCost: 6, secondsPerCost: 5, bonusSeconds: 0 },
        { minCost: 6, maxCost: 12, secondsPerCost: 8, bonusSeconds: 0 },
        { minCost: 12, maxCost: null, secondsPerCost: 12, bonusSeconds: 0 },
      ],
      draftBonusSecondsPerCost: 0,
    },
  }
}
