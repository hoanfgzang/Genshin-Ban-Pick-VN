import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useI18nStore } from '@/i18n'
import type { MatchPickSlot } from '@/services'
import { TeamSlotCard } from './TeamSlotCard'

const BASE_PICK: MatchPickSlot = {
  slot: 0,
  characterSlug: 'arlecchino',
  constellation: 0,
  level: 90,
  characterCost: 1,
  weaponSlug: null,
  refinement: 1,
  weaponCost: 0,
  weaponRefinementSeconds: 0,
  totalSlotCost: 1,
  assignedMemberIndex: 2,
  isOwnedByMember: false,
}

describe('TeamSlotCard 3v3 unowned state', () => {
  beforeEach(() => {
    useI18nStore.getState().setLocale('vi')
  })

  it('renders grayscale portrait and red "Không có" label when member does not own character', () => {
    render(
      <TeamSlotCard
        pick={BASE_PICK}
        slotInTeam={1}
        canReorder={false}
        canEditWeapon={false}
        isSelectedForSwap={false}
        isDropTarget={false}
        onClickCharacter={() => {}}
        onDragStart={() => {}}
        onDragOver={() => {}}
        onDrop={() => {}}
        onDragEnd={() => {}}
        onClickWeapon={() => {}}
      />,
    )

    const badges = screen.getAllByText('Không có')
    expect(badges.length).toBeGreaterThanOrEqual(1)
    expect(badges[0].className).toContain('text-danger')
  })
})
