import { useMemo, useState } from 'react'
import { Chip } from '@/components/ui/Chip'
import { ElementIcon } from '@/components/ui/ElementIcon'
import {
  ELEMENTS,
  WEAPONS,
  type Character,
  type Element,
  type Rarity,
  type WeaponType,
} from '@/domain/character'
import { CHARACTER_BY_SLUG, CHARACTERS } from '@/domain/characters'
import { calcCharacterCost, formatCost, getCharacterCustomCosts } from '@/domain/cost'
import type { DraftStep, MatchSide } from '@/domain/ruleset'
import {
  getOwnedTraveler,
  getTravelerElement,
  getTravelerElementSlug,
  isTravelerElementSlug,
  isTravelerGenderSlug,
  TRAVELER_ELEMENT_SLUGS,
} from '@/domain/traveler'
import {
  getCharacterName,
  getElementLabel,
  getIntlLocale,
  getWeaponTypeLabel,
  matchesCharacterQuery,
  useT,
} from '@/i18n'
import { cn } from '@/lib/cn'
import type { MatchState } from '@/services'

type SortKey = 'cost' | 'name' | 'element'

interface Props {
  state: MatchState
  mySide: MatchSide | null
  isCaptain: boolean
  selectedSlug: string | null
  onSelectCharacter: (slug: string) => void
  onDoubleClickCharacter: (slug: string) => void
  onRequestTravelerElement: (side: MatchSide, autoSubmit: boolean) => void
}

const COMPACT_CHIP_CLS = 'h-7 px-2 text-[11px]'

export function Team3v3RosterGrid({
  state,
  mySide,
  isCaptain,
  selectedSlug,
  onSelectCharacter,
  onDoubleClickCharacter,
  onRequestTravelerElement,
}: Props) {
  const { t, locale } = useT()
  const intlLocale = getIntlLocale(locale)
  const [query, setQuery] = useState('')
  const [element, setElement] = useState<Element | null>(null)
  const [weapon, setWeapon] = useState<WeaponType | null>(null)
  const [rarity, setRarity] = useState<Rarity | null>(null)
  const [sortBy, setSortBy] = useState<SortKey>('cost')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [showWeaponFilters, setShowWeaponFilters] = useState(false)

  const currentStep: DraftStep | null = state.ruleset.draftSteps[state.currentStepIndex] ?? null
  const isMyTurn = Boolean(currentStep && mySide === currentStep.side && isCaptain)

  const bannedSet = useMemo(() => {
    const s = new Set<string>()
    for (const sideKey of ['blue', 'red'] as const) {
      for (const slug of state.sides[sideKey].bans) {
        if (slug) s.add(slug)
      }
    }
    return s
  }, [state.sides])

  const allPickedSet = useMemo(() => {
    const s = new Set<string>()
    for (const sideKey of ['blue', 'red'] as const) {
      for (const p of state.sides[sideKey].picks) {
        s.add(p.characterSlug)
      }
    }
    return s
  }, [state.sides])

  const bluePickedSet = useMemo(
    () => new Set(state.sides.blue.picks.map((p) => p.characterSlug)),
    [state.sides.blue.picks],
  )
  const redPickedSet = useMemo(
    () => new Set(state.sides.red.picks.map((p) => p.characterSlug)),
    [state.sides.red.picks],
  )

  const activeSide: MatchSide = currentStep?.side ?? mySide ?? 'blue'
  const sideTravelerCount = state.sides[activeSide].picks.filter((p) =>
    isTravelerElementSlug(p.characterSlug),
  ).length
  const teamMembersForDots = mySide ? (state.sides[mySide].members ?? []) : []

  const trimmedQuery = query.trim()
  const hasActiveFilter = Boolean(trimmedQuery || element || weapon || rarity)

  const list = useMemo(() => {
    const matchesFilter = (c: Character): boolean => {
      if (trimmedQuery && !matchesCharacterQuery(c, trimmedQuery)) return false
      if (element && c.element !== element) return false
      if (weapon && c.weapon !== weapon) return false
      if (rarity && c.rarity !== rarity) return false
      return true
    }

    const candidates: Character[] = CHARACTERS.filter(
      (c) => !isTravelerGenderSlug(c.slug) && matchesFilter(c),
    )
    if (element !== null) {
      const elSlug = getTravelerElementSlug(element)
      const base = CHARACTER_BY_SLUG.get('traveler-boy')
      if (base) {
        const synthesized: Character = {
          ...base,
          id: elSlug,
          slug: elSlug,
          element,
          name: `${base.name} (${getElementLabel(element, locale)})`,
        }
        if (matchesFilter(synthesized)) candidates.push(synthesized)
      }
    } else {
      const base = CHARACTER_BY_SLUG.get('traveler-boy')
      if (base && matchesFilter(base)) candidates.push(base)
    }

    const dir = sortDir === 'asc' ? 1 : -1
    const elIdx = (el: Element | null) => (el ? ELEMENTS.indexOf(el) : ELEMENTS.length)
    return [...candidates].sort((a, b) => {
      const nameA = isTravelerGenderSlug(a.slug) ? t('traveler.name') : getCharacterName(a, locale)
      const nameB = isTravelerGenderSlug(b.slug) ? t('traveler.name') : getCharacterName(b, locale)
      if (sortBy === 'name') return dir * nameA.localeCompare(nameB, intlLocale)
      if (sortBy === 'element') {
        const d = elIdx(a.element) - elIdx(b.element)
        return d !== 0 ? dir * d : nameA.localeCompare(nameB, intlLocale)
      }
      const cA = calcCharacterCost(a.slug, 0, state.ruleset.costRules)
      const cB = calcCharacterCost(b.slug, 0, state.ruleset.costRules)
      if (cA !== cB) return dir * (cA - cB)
      if (b.rarity !== a.rarity) return b.rarity - a.rarity
      return nameA.localeCompare(nameB, intlLocale)
    })
  }, [trimmedQuery, element, weapon, rarity, sortBy, sortDir, locale, intlLocale, state.ruleset.costRules, t])

  const handleSort = (key: SortKey) => {
    if (sortBy === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortBy(key)
      setSortDir(key === 'cost' ? 'desc' : 'asc')
    }
  }

  return (
    <section
      className={cn(
        'panel flex flex-col gap-2.5 p-3',
        currentStep
          ? currentStep.side === 'blue'
            ? 'border-hydro/70 ring-1 ring-hydro/40'
            : 'border-danger/70 ring-1 ring-danger/40'
          : 'border-line',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-black tracking-wider text-amber-300 uppercase">
            3v3 · BETA
          </span>
          <h3 className="text-sm font-bold text-text">{t('match.roster3v3.title')}</h3>
          <span className="text-xs text-muted">
            {t('match.roster3v3.poolHint')}
          </span>
        </div>
        {mySide && teamMembersForDots.length > 0 && (
          <div className="flex items-center gap-2 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-success" />
              {t('match.roster3v3.ownedLegend')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-line" />
              {t('match.roster3v3.missingLegend')}
            </span>
          </div>
        )}
      </div>

      {/* Bộ lọc */}
      <div className="flex flex-col gap-1.5 rounded-lg border border-line/50 bg-bg/55 p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('match.roster3v3.searchPlaceholder')}
            aria-label={t('match.roster3v3.searchPlaceholder')}
            className="h-8 min-w-44 flex-1 rounded-lg border border-line bg-bg/75 px-3 text-xs text-text focus:border-gold focus:outline-none"
          />
          {(['cost', 'name', 'element'] as const).map((key) => {
            const active = sortBy === key
            const arrow = active ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''
            const label =
              key === 'cost'
                ? t('match.roster.sortCost')
                : key === 'name'
                  ? t('match.roster.sortName')
                  : t('match.roster.sortElement')
            return (
              <Chip
                key={key}
                active={active}
                onClick={() => handleSort(key)}
                className={COMPACT_CHIP_CLS}
              >
                {label}
                {arrow}
              </Chip>
            )
          })}
          {([5, 4] as Rarity[]).map((r) => (
            <Chip
              key={r}
              active={rarity === r}
              onClick={() => setRarity((cur) => (cur === r ? null : r))}
              className={COMPACT_CHIP_CLS}
            >
              {r}★
            </Chip>
          ))}
          <Chip
            active={showWeaponFilters || Boolean(weapon)}
            onClick={() => setShowWeaponFilters((v) => !v)}
            className={COMPACT_CHIP_CLS}
          >
            {t('match.roster.weaponFilter')}
          </Chip>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setElement(null)
                setWeapon(null)
                setRarity(null)
              }}
              className="cursor-pointer px-1.5 text-[11px] font-semibold text-gold hover:underline"
            >
              {t('match.roster.clearFilter')}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Chip active={element === null} onClick={() => setElement(null)} className={COMPACT_CHIP_CLS}>
            {t('match.roster.allElements')}
          </Chip>
          {ELEMENTS.map((el) => (
            <Chip
              key={el}
              active={element === el}
              onClick={() => setElement((cur) => (cur === el ? null : el))}
              className={COMPACT_CHIP_CLS}
            >
              <ElementIcon element={el} className="size-3" />
              {getElementLabel(el, locale)}
            </Chip>
          ))}
          {showWeaponFilters && (
            <>
              <span className="mx-0.5 h-4 w-px bg-line" />
              {WEAPONS.map((wt) => (
                <Chip
                  key={wt}
                  active={weapon === wt}
                  onClick={() => setWeapon((cur) => (cur === wt ? null : wt))}
                  className={COMPACT_CHIP_CLS}
                >
                  {getWeaponTypeLabel(wt, locale)}
                </Chip>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Lưới toàn bộ nhân vật game */}
      <div className="max-h-[34rem] overflow-y-auto pr-1">
        <div className="grid grid-cols-4 items-start gap-1.5 min-[440px]:grid-cols-5 sm:grid-cols-7 md:grid-cols-9 lg:grid-cols-11 xl:grid-cols-12 2xl:grid-cols-14">
          {list.map((c) => {
            const isGenericTraveler = isTravelerGenderSlug(c.slug)
            const isElTraveler = isTravelerElementSlug(c.slug)
            const hasAvailableBanEl = isGenericTraveler
              ? TRAVELER_ELEMENT_SLUGS.some((s) => !bannedSet.has(s) && !allPickedSet.has(s))
              : false
            const hasAvailablePickEl = isGenericTraveler
              ? sideTravelerCount < 3 &&
                TRAVELER_ELEMENT_SLUGS.some(
                  (s) =>
                    !bannedSet.has(s) &&
                    (state.ruleset.allowDuplicatePick || !allPickedSet.has(s)),
                )
              : false

            const isBanned = isGenericTraveler ? !hasAvailableBanEl : bannedSet.has(c.slug)
            const pickedByBlue = !isGenericTraveler && bluePickedSet.has(c.slug)
            const pickedByRed = !isGenericTraveler && redPickedSet.has(c.slug)
            const isPicked = pickedByBlue || pickedByRed

            let selectable = false
            if (isMyTurn && currentStep) {
              if (currentStep.action === 'ban') {
                selectable = isGenericTraveler ? hasAvailableBanEl : !isBanned && !isPicked
              } else {
                selectable = isGenericTraveler
                  ? hasAvailablePickEl
                  : isElTraveler
                    ? sideTravelerCount < 3 &&
                      !isBanned &&
                      !state.sides[currentStep.side].picks.some((p) => p.characterSlug === c.slug) &&
                      (state.ruleset.allowDuplicatePick || !isPicked)
                    : !isBanned && (state.ruleset.allowDuplicatePick || !isPicked)
              }
            }

            const isSelected =
              selectable &&
              (isGenericTraveler ? isTravelerElementSlug(selectedSlug) : selectedSlug === c.slug)
            const selectedTravelerEl =
              isSelected && isGenericTraveler ? getTravelerElement(selectedSlug) : null
            const baseCost = calcCharacterCost(c.slug, 0, state.ruleset.costRules)
            const hasCustom = !isGenericTraveler && getCharacterCustomCosts(c.slug, state.ruleset.costRules).length > 0
            const displayName = isGenericTraveler ? t('traveler.name') : getCharacterName(c, locale)

            const memberStates = teamMembersForDots.map((m) => {
              const owned =
                isGenericTraveler || isElTraveler
                  ? getOwnedTraveler(m.ownedCharacters)?.entry
                  : m.ownedCharacters[c.slug]
              return {
                slotIndex: m.slotIndex,
                name: m.player?.displayName ?? `P${m.slotIndex + 1}`,
                owned,
              }
            })
            const ownershipTooltip = memberStates.length
              ? '\n' +
                memberStates
                  .map(
                    (ms) =>
                      `P${ms.slotIndex + 1} (${ms.name}): ${ms.owned ? `C${ms.owned.constellation}` : t('match.slot.notOwned')}`,
                  )
                  .join(' · ')
              : ''

            return (
              <button
                key={c.slug}
                type="button"
                disabled={!selectable}
                onClick={() => {
                  if (!selectable) return
                  if (isGenericTraveler) {
                    onRequestTravelerElement(activeSide, false)
                    return
                  }
                  onSelectCharacter(c.slug)
                }}
                onDoubleClick={() => {
                  if (!selectable) return
                  if (isGenericTraveler) {
                    onRequestTravelerElement(activeSide, true)
                    return
                  }
                  onDoubleClickCharacter(c.slug)
                }}
                title={`${displayName} · C0 ${formatCost(baseCost)} cost${ownershipTooltip}`}
                className={cn(
                  'group relative flex flex-col overflow-hidden rounded border text-left transition',
                  selectable ? 'cursor-pointer hover:-translate-y-0.5 hover:border-gold-strong' : 'cursor-default',
                  isSelected
                    ? 'z-10 scale-[1.03] border-gold-strong ring-2 ring-gold-strong'
                    : 'border-line/70',
                  (isBanned || isPicked) && 'opacity-35 grayscale',
                )}
              >
                <div
                  className={cn(
                    'relative aspect-square w-full shrink-0 bg-gradient-to-br',
                    c.rarity === 5 ? 'from-r5-from to-r5-to' : 'from-r4-from to-r4-to',
                  )}
                >
                  <img src={c.icon} alt={displayName} loading="lazy" className="size-full object-cover" />
                  {(c.element ?? selectedTravelerEl) && (
                    <ElementIcon
                      element={(c.element ?? selectedTravelerEl)!}
                      className="absolute top-0.5 left-0.5 size-3.5"
                    />
                  )}
                  {isGenericTraveler && !selectedTravelerEl && (
                    <span className="absolute top-0.5 left-0.5 rounded bg-black/75 px-1 py-0.2 text-[8px] font-bold text-gold-strong">
                      7
                    </span>
                  )}
                  {baseCost > 0 && !isGenericTraveler && (
                    <span className="absolute top-0.5 right-0.5 rounded bg-black/80 px-1 py-0.2 font-mono text-[9px] font-bold text-gold-strong">
                      {formatCost(baseCost)}
                    </span>
                  )}
                  {hasCustom && (
                    <span
                      className={cn(
                        'absolute right-0.5 rounded bg-hydro/90 px-1 py-0.2 text-[8px] font-black text-bg',
                        baseCost > 0 ? 'top-4' : 'top-0.5',
                      )}
                    >
                      {t('match.roster.customBadge')}
                    </span>
                  )}
                  {memberStates.length > 0 && (
                    <div className="absolute right-0.5 bottom-0.5 flex items-center gap-0.5 rounded bg-black/75 px-1 py-0.5">
                      {memberStates.map((ms) => (
                        <span
                          key={ms.slotIndex}
                          className={cn(
                            'size-1.5 rounded-full',
                            ms.owned ? 'bg-success' : 'bg-white/25',
                          )}
                        />
                      ))}
                    </div>
                  )}
                  {isBanned && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-[10px] font-black text-danger">
                      BAN
                    </span>
                  )}
                  {!isBanned && isPicked && (
                    <span
                      className={cn(
                        'absolute inset-0 flex items-center justify-center bg-black/55 text-[10px] font-black',
                        pickedByBlue && !pickedByRed
                          ? 'text-hydro'
                          : pickedByRed && !pickedByBlue
                            ? 'text-danger'
                            : 'text-gold-strong',
                      )}
                    >
                      PICK
                    </span>
                  )}
                </div>
                <div className="truncate bg-panel px-1 py-0.5 text-center text-[10px] font-medium text-text">
                  {displayName}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
