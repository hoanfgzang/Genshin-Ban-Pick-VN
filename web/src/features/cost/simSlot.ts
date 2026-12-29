export interface SimSlot {
  id: string
  characterSlug: string
  constellation: number
  charCustomCostId: string | null
  weaponSlug: string | null
  refinement: number
  weaponCustomCostId: string | null
}

function makeSlotId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function createSimSlot(partial: Omit<SimSlot, 'id'>): SimSlot {
  return { id: makeSlotId(), ...partial }
}
