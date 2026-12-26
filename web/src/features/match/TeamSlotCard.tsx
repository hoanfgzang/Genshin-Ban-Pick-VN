import type { DragEvent } from 'react'
import { ElementIcon } from '@/components/ui/ElementIcon'
import type { Element } from '@/domain/character'
import {
  formatCost,
  formatSeconds,
  getCharacterCustomCosts,
  getWeaponCustomCostMode,
  getWeaponCustomCosts,
} from '@/domain/cost'
import type { CostRules } from '@/domain/ruleset'
import { resolveCharacterForOwned } from '@/domain/traveler'
import { getWeapon } from '@/domain/weapons'
import { getCharacterName, getWeaponName, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { MatchPickSlot, SideOwnedChar } from '@/services'

interface Props {
  pick: MatchPickSlot
  slotInTeam: number
  ownedCharacters?: Record<string, SideOwnedChar>
  costRules?: CostRules
  canReorder: boolean
  canEditWeapon: boolean
  isSelectedForSwap: boolean
  isDropTarget: boolean
  onClickCharacter: () => void
  onDragStart: (e: DragEvent<HTMLElement>) => void
  onDragOver: (e: DragEvent<HTMLElement>) => void
  onDrop: (e: DragEvent<HTMLElement>) => void
  onDragEnd: () => void
  onClickWeapon: () => void
}

const ELEMENT_GLOW: Record<Element, string> = {
  pyro: 'from-pyro/30 via-transparent to-transparent',
  hydro: 'from-hydro/30 via-transparent to-transparent',
  anemo: 'from-anemo/30 via-transparent to-transparent',
  electro: 'from-electro/30 via-transparent to-transparent',
  dendro: 'from-dendro/30 via-transparent to-transparent',
  cryo: 'from-cryo/30 via-transparent to-transparent',
  geo: 'from-geo/30 via-transparent to-transparent',
}

export function TeamSlotCard({
  pick,
  slotInTeam,
  ownedCharacters,
  costRules,
  canReorder,
  canEditWeapon,
  isSelectedForSwap,
  isDropTarget,
  onClickCharacter,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onClickWeapon,
}: Props) {
  const { t, locale } = useT()
  const char = resolveCharacterForOwned(pick.characterSlug, ownedCharacters)
  const charName = char ? getCharacterName(char, locale) : pick.characterSlug
  const weapon = pick.weaponSlug ? getWeapon(pick.weaponSlug) : null
  const weaponName = weapon ? getWeaponName(weapon, locale) : null
  const weaponRefSec = pick.weaponRefinementSeconds ?? 0
  const hasCharCustomOptions = costRules
    ? getCharacterCustomCosts(pick.characterSlug, costRules).length > 0
    : false
  const hasCharCustomActive = Boolean(pick.characterCustomCostNote)
  const hasWeaponCustomActive = Boolean(pick.weaponCustomCostNote)
  const activeWeaponCustom =
    costRules && pick.weaponSlug && pick.weaponCustomCostId
      ? getWeaponCustomCosts(pick.weaponSlug, costRules).find(
          (wc) => wc.id === pick.weaponCustomCostId,
        )
      : undefined
  const isWeaponSignatureActive = Boolean(
    activeWeaponCustom && getWeaponCustomCostMode(activeWeaponCustom) === 'signature',
  )
  const isUnownedByMember = pick.isOwnedByMember === false

  const cardInner = (
    <>
      {/* Nền gradient độ hiếm + ánh sáng nguyên tố */}
      <div
        className={cn(
          'relative min-h-0 flex-1 overflow-hidden bg-gradient-to-b',
          isUnownedByMember
            ? 'from-bg via-bg/80 to-bg'
            : char?.rarity === 5
              ? 'from-r5-from/85 via-bg/70 to-r5-to/90'
              : 'from-r4-from/85 via-bg/70 to-r4-to/90',
        )}
      >
        {char?.element && !isUnownedByMember && (
          <div
            aria-hidden="true"
            className={cn('pointer-events-none absolute inset-0 bg-gradient-to-t', ELEMENT_GLOW[char.element])}
          />
        )}

        {char && (
          <img
            src={char.card ?? char.icon}
            alt={charName}
            draggable={false}
            loading="lazy"
            className={cn(
              'absolute inset-0 size-full select-none transition-transform duration-200',
              char.card ? 'object-cover object-center' : 'object-contain p-2',
              isUnownedByMember && 'opacity-60 grayscale contrast-110',
              canReorder && 'group-hover:scale-105',
            )}
          />
        )}

        {isUnownedByMember && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 px-1">
            <span className="rounded border border-danger/70 bg-black/85 px-1.5 py-0.5 text-center text-[10px] font-black tracking-wide text-danger uppercase shadow">
              {t('match.slot.notOwned')}
            </span>
          </div>
        )}

        {/* Số thứ tự vị trí trong team (1..4) & badge Custom Cost */}
        <div className="absolute top-1 left-1 flex items-center gap-1">
          <span className="rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-text/90">
            {slotInTeam}
          </span>
          {hasCharCustomActive && (
            <span
              title={t('match.slot.charCustomTitle', { note: pick.characterCustomCostNote ?? '' })}
              className="rounded bg-hydro/90 px-1 py-0.5 text-[9px] font-black leading-none text-bg shadow"
            >
              {t('match.roster.customBadge')}
            </span>
          )}
        </div>

        {/* Nguyên tố & biểu tượng kéo */}
        <div className="absolute top-1 right-1 flex items-center gap-1">
          {canReorder && (
            <span
              aria-hidden="true"
              className="rounded bg-black/60 px-1 py-0.5 text-[10px] leading-none text-gold-strong opacity-80 group-hover:opacity-100"
            >
              ⋮⋮
            </span>
          )}
          {char?.element && <ElementIcon element={char.element} className="size-3.5" />}
        </div>

        {/* Lv | C{n} & cost nổi bật trên đáy ảnh chân dung */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-1 pt-4 pb-1 sm:px-1.5">
          {isUnownedByMember ? (
            <span className="rounded bg-danger/20 px-1 py-0.5 font-mono text-[9px] font-black leading-none text-danger sm:text-[10.3px]">
              {t('match.slot.notOwned')}
            </span>
          ) : (
            <span
              className={cn(
                'rounded px-1 py-0.5 font-mono text-[9px] font-black leading-none sm:text-[10.3px]',
                pick.level === 100
                  ? 'bg-gradient-to-r from-gold-strong to-geo text-bg'
                  : pick.level === 95
                    ? 'bg-hydro text-bg'
                    : 'bg-black/75 text-white',
              )}
            >
              {pick.level}|C{pick.constellation}
            </span>
          )}
          {pick.characterCost > 0 && (
            <span className="rounded bg-black/80 px-1 py-0.5 text-[9px] font-bold leading-none text-gold-strong sm:text-[10.3px]">
              +{formatCost(pick.characterCost)}
            </span>
          )}
        </div>
      </div>

      {/* Thanh đáy hiển thị tên nhân vật: chữ đen nền trắng */}
      <div className="truncate bg-white px-1 py-0.5 text-center text-[10px] font-bold leading-tight text-black sm:px-1.5 sm:py-1 sm:text-[11.33px]">
        {charName}
      </div>
    </>
  )

  const charTitle = `${charName}${
    hasCharCustomActive
      ? t('match.slot.charCustomInline', { note: pick.characterCustomCostNote ?? '' })
      : ''
  }${canReorder ? t('match.slot.reorderTitle') : ''}`

  return (
    <div className="flex min-w-0 flex-col gap-1 sm:gap-1.5">
      {/* Thẻ nhân vật dọc (kéo-thả hoặc bấm để đổi vị trí) */}
      {canReorder ? (
        <button
          type="button"
          draggable
          onClick={onClickCharacter}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onDragEnd={onDragEnd}
          title={charTitle}
          aria-pressed={isSelectedForSwap}
          className={cn(
            'group relative flex aspect-[2/3.5] min-h-28 w-full cursor-grab flex-col overflow-hidden rounded-lg border text-left transition active:cursor-grabbing sm:aspect-[2/4.1] sm:min-h-36 xl:aspect-[2/4.6] xl:min-h-48',
            isSelectedForSwap
              ? 'border-gold-strong ring-2 ring-gold-strong shadow-[0_0_18px_rgba(244,223,168,0.45)]'
              : isDropTarget
                ? 'scale-[1.03] border-gold-strong ring-2 ring-gold'
                : isUnownedByMember
                  ? 'border-danger/80 hover:-translate-y-0.5 hover:border-danger'
                  : 'border-line/80 hover:-translate-y-0.5 hover:border-gold',
          )}
        >
          {cardInner}
        </button>
      ) : (
        <div
          title={charTitle}
          className={cn(
            'relative flex aspect-[2/3.5] min-h-28 w-full flex-col overflow-hidden rounded-lg border sm:aspect-[2/4.1] sm:min-h-36 xl:aspect-[2/4.6] xl:min-h-48',
            isUnownedByMember ? 'border-danger/80' : 'border-line/80',
          )}
        >
          {cardInner}
        </div>
      )}

      {canEditWeapon && hasCharCustomOptions && (
        <button
          type="button"
          onClick={onClickWeapon}
          title={
            hasCharCustomActive
              ? t('match.slot.charCustomOnTitle', { note: pick.characterCustomCostNote ?? '' })
              : t('match.slot.charCustomOffTitle')
          }
          className={cn(
            'cursor-pointer truncate rounded border px-1.5 py-0.5 text-center text-[10px] font-bold transition',
            hasCharCustomActive
              ? 'border-hydro bg-hydro/20 text-hydro'
              : 'border-hydro/40 bg-hydro/5 text-muted hover:border-hydro hover:text-text',
          )}
        >
          {hasCharCustomActive ? t('match.slot.charCustomOn') : t('match.slot.charCustomOff')}
        </button>
      )}

      {/* Ô vũ khí ngay phía dưới thẻ nhân vật */}
      <button
        type="button"
        disabled={!canEditWeapon}
        onClick={onClickWeapon}
        title={
          weapon && weaponName
            ? `${weaponName} (R${pick.refinement} · +${formatCost(pick.weaponCost)} cost${weaponRefSec > 0 ? ` · +${formatSeconds(weaponRefSec)}` : ''}${hasWeaponCustomActive ? ` · ${isWeaponSignatureActive ? t('match.slot.signatureTag') : t('match.slot.weaponCustomTag')}: ${pick.weaponCustomCostNote}` : ''})`
            : canEditWeapon
              ? t('match.slot.defaultWeaponEditable')
              : t('match.slot.defaultWeaponReadonly')
        }
        className={cn(
          'relative flex h-16 flex-col overflow-hidden rounded-lg border transition sm:h-20 lg:h-24',
          canEditWeapon ? 'cursor-pointer hover:border-gold-strong' : 'cursor-default',
          weapon
            ? 'border-line/80 bg-panel-2/80'
            : canEditWeapon
              ? 'border-dashed border-gold/65 bg-gold/10 hover:bg-gold/15'
              : 'border-line/60 bg-panel-2/50',
        )}
      >
        {weapon && weaponName ? (
          <>
            <div
              className={cn(
                'relative flex flex-1 items-center justify-center overflow-hidden bg-gradient-to-br p-0.5',
                weapon.rarity === 5 ? 'from-r5-from/80 to-r5-to/80' : 'from-r4-from/80 to-r4-to/80',
              )}
            >
              <img
                src={weapon.icon}
                alt={weaponName}
                loading="lazy"
                className="size-10 max-h-full max-w-full object-contain drop-shadow sm:size-12 xl:size-15"
              />
              {weaponRefSec > 0 && (
                <span className="absolute top-0.5 left-0.5 rounded bg-black/80 px-1 py-0.2 text-[9.27px] font-bold text-pyro">
                  +{formatSeconds(weaponRefSec)}
                </span>
              )}
              {hasWeaponCustomActive && (
                <span
                  className={cn(
                    'absolute bottom-0.5 left-0.5 rounded px-1 py-0.2 text-[8px] font-black text-bg',
                    isWeaponSignatureActive ? 'bg-gold-strong' : 'bg-hydro/90',
                  )}
                >
                  {isWeaponSignatureActive
                    ? t('match.slot.signatureTag')
                    : t('match.roster.customBadge')}
                </span>
              )}
              {pick.weaponCost > 0 && (
                <span className="absolute top-0.5 right-0.5 rounded bg-black/75 px-1 py-0.2 text-[9.27px] font-bold text-gold-strong">
                  +{formatCost(pick.weaponCost)}
                </span>
              )}
            </div>
            <div className="flex items-center justify-center gap-1 bg-black/85 px-1 py-0.5 font-mono text-[10.3px] font-bold text-text">
              <span className="truncate font-sans font-medium text-muted max-w-[65%]">
                {weaponName}
              </span>
              <span className="text-gold-strong">R{pick.refinement}</span>
            </div>
          </>
        ) : canEditWeapon ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-0.5 px-1 text-center">
            <span className="text-xs font-bold text-gold-strong">{t('match.slot.addWeapon')}</span>
            <span className="text-[9px] text-muted">{t('match.slot.default4Short')}</span>
          </div>
        ) : (
          <>
            <div className="relative flex flex-1 flex-col items-center justify-center bg-gradient-to-br from-r4-from/45 to-r4-to/45 px-1 text-center">
              <span className="rounded bg-black/55 px-1.5 py-0.5 font-mono text-xs font-extrabold text-text">
                4★
              </span>
              <span className="mt-1 text-[9px] font-medium text-muted">0 cost</span>
            </div>
            <div className="bg-black/85 px-1 py-0.5 text-center text-[10px] font-semibold text-muted">
              {t('match.slot.weapon4Label')}
            </div>
          </>
        )}
      </button>
    </div>
  )
}
