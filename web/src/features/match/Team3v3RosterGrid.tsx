import { useEffect, useMemo, useRef, useState } from 'react'
import { ElementIcon } from '@/components/ui/ElementIcon'
import { Chip } from '@/components/ui/Chip'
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

interface TeammateOwnership {
  slotIndex: number
  name: string
  constellation: number | null
}

interface InspectedCard {
  slug: string
  displayName: string
  lookupKey: string
  rect: {
    top: number
    bottom: number
    left: number
    width: number
  }
}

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
const LONG_PRESS_MS = 380
const LONG_PRESS_MOVE_PX = 10
const TRAVELER_KEY = '__traveler__'
const POPOVER_WIDTH_PX = 248
const POPOVER_EST_HEIGHT_PX = 148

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
  const [inspected, setInspected] = useState<InspectedCard | null>(null)

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const suppressNextClickRef = useRef(false)
  const gridContainerRef = useRef<HTMLDivElement | null>(null)

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    touchStartRef.current = null
  }

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        clearTimeout(longPressTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!inspected) return
    const close = () => setInspected(null)
    const onPointerDownOutside = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (gridContainerRef.current && target && !gridContainerRef.current.contains(target)) {
        close()
      }
    }
    window.addEventListener('scroll', close, { passive: true, capture: true })
    window.addEventListener('resize', close, { passive: true })
    document.addEventListener('pointerdown', onPointerDownOutside)
    return () => {
      window.removeEventListener('scroll', close, { capture: true })
      window.removeEventListener('resize', close)
      document.removeEventListener('pointerdown', onPointerDownOutside)
    }
  }, [inspected])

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
  const teamMembers = useMemo(
    () => (mySide ? (state.sides[mySide].members ?? []) : []),
    [mySide, state.sides],
  )

  // Precomputed O(1) teammate constellation lookup map
  const ownershipBySlug = useMemo(() => {
    const map = new Map<string, TeammateOwnership[]>()
    if (teamMembers.length === 0) return map

    const travelerEntries: TeammateOwnership[] = teamMembers.map((m) => {
      const owned = getOwnedTraveler(m.ownedCharacters)?.entry
      return {
        slotIndex: m.slotIndex,
        name: m.player?.displayName ?? `P${m.slotIndex + 1}`,
        constellation: owned ? owned.constellation : null,
      }
    })
    map.set(TRAVELER_KEY, travelerEntries)

    const allSlugs = new Set<string>()
    for (const m of teamMembers) {
      for (const slug of Object.keys(m.ownedCharacters)) {
        if (!isTravelerGenderSlug(slug) && !isTravelerElementSlug(slug)) {
          allSlugs.add(slug)
        }
      }
    }

    for (const slug of allSlugs) {
      map.set(
        slug,
        teamMembers.map((m) => {
          const owned = m.ownedCharacters[slug]
          return {
            slotIndex: m.slotIndex,
            name: m.player?.displayName ?? `P${m.slotIndex + 1}`,
            constellation: owned ? owned.constellation : null,
          }
        }),
      )
    }

    return map
  }, [teamMembers])

  const defaultOwnership = useMemo<TeammateOwnership[]>(
    () =>
      teamMembers.map((m) => ({
        slotIndex: m.slotIndex,
        name: m.player?.displayName ?? `P${m.slotIndex + 1}`,
        constellation: null,
      })),
    [teamMembers],
  )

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

  const openInspector = (
    el: HTMLElement,
    slug: string,
    displayName: string,
    lookupKey: string,
  ) => {
    if (teamMembers.length === 0) return
    const r = el.getBoundingClientRect()
    setInspected({
      slug,
      displayName,
      lookupKey,
      rect: { top: r.top, bottom: r.bottom, left: r.left, width: r.width },
    })
  }

  const inspectedRows = inspected
    ? (ownershipBySlug.get(inspected.lookupKey) ?? defaultOwnership)
    : []

  const inspectedLookupSlug = inspected
    ? inspected.lookupKey === TRAVELER_KEY
      ? 'traveler-anemo'
      : inspected.lookupKey
    : ''
  const inspectedCustomCount = inspectedLookupSlug
    ? getCharacterCustomCosts(inspectedLookupSlug, state.ruleset.costRules).length
    : 0

  const popoverStyle = (() => {
    if (!inspected || typeof window === 'undefined') return undefined
    const margin = 8
    const centerX = inspected.rect.left + inspected.rect.width / 2
    const clampedLeft = Math.min(
      Math.max(margin, centerX - POPOVER_WIDTH_PX / 2),
      Math.max(margin, window.innerWidth - POPOVER_WIDTH_PX - margin),
    )
    const spaceAbove = inspected.rect.top - margin
    const showBelow = spaceAbove < POPOVER_EST_HEIGHT_PX && window.innerHeight - inspected.rect.bottom > spaceAbove
    const top = showBelow
      ? Math.min(inspected.rect.bottom + 6, Math.max(margin, window.innerHeight - POPOVER_EST_HEIGHT_PX - margin))
      : Math.max(margin, inspected.rect.top - 6)
    return {
      left: `${clampedLeft}px`,
      top: `${top}px`,
      width: `${POPOVER_WIDTH_PX}px`,
      transform: showBelow ? undefined : 'translateY(-100%)',
    }
  })()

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
        {mySide && teamMembers.length > 0 && (
          <span className="text-[11px] font-medium text-muted">
            {t('match.roster3v3.hoverHint')}
          </span>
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

      {/* Lưới toàn bộ nhân vật game (tối giản: chỉ avatar + tên) */}
      <div
        ref={gridContainerRef}
        className="max-h-[34rem] overflow-y-auto pr-1"
        onScroll={() => {
          if (inspected) setInspected(null)
        }}
      >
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
            const displayName = isGenericTraveler ? t('traveler.name') : getCharacterName(c, locale)
            const lookupKey = isGenericTraveler || isElTraveler ? TRAVELER_KEY : c.slug

            return (
              <button
                key={c.slug}
                type="button"
                aria-disabled={!selectable}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') {
                    openInspector(e.currentTarget, c.slug, displayName, lookupKey)
                  }
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === 'mouse') {
                    setInspected((cur) => (cur?.slug === c.slug ? null : cur))
                  }
                }}
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' || teamMembers.length === 0) return
                  clearLongPress()
                  suppressNextClickRef.current = false
                  touchStartRef.current = { x: e.clientX, y: e.clientY }
                  const targetEl = e.currentTarget
                  longPressTimerRef.current = setTimeout(() => {
                    suppressNextClickRef.current = true
                    openInspector(targetEl, c.slug, displayName, lookupKey)
                    longPressTimerRef.current = null
                  }, LONG_PRESS_MS)
                }}
                onPointerMove={(e) => {
                  if (!touchStartRef.current) return
                  const dx = e.clientX - touchStartRef.current.x
                  const dy = e.clientY - touchStartRef.current.y
                  if (Math.hypot(dx, dy) > LONG_PRESS_MOVE_PX) {
                    clearLongPress()
                  }
                }}
                onPointerUp={clearLongPress}
                onPointerCancel={clearLongPress}
                onContextMenu={(e) => {
                  if (teamMembers.length > 0 && suppressNextClickRef.current) {
                    e.preventDefault()
                  }
                }}
                onClick={() => {
                  if (suppressNextClickRef.current) {
                    suppressNextClickRef.current = false
                    return
                  }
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
                className={cn(
                  'group relative flex flex-col overflow-hidden rounded border text-left transition select-none',
                  selectable ? 'cursor-pointer hover:-translate-y-0.5 hover:border-gold-strong' : 'cursor-default',
                  isSelected
                    ? 'z-10 scale-[1.03] border-gold-strong ring-2 ring-gold-strong'
                    : inspected?.slug === c.slug
                      ? 'z-10 border-gold/80'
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
                  <img
                    src={c.icon}
                    alt={displayName}
                    loading="lazy"
                    draggable={false}
                    className="size-full object-cover"
                  />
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

      {/* Singleton Floating Popover — chỉ mount 1 node duy nhất cho toàn bộ kho pick */}
      {inspected && teamMembers.length > 0 && (
        <div
          role="tooltip"
          data-teammate-ownership-popover
          style={popoverStyle}
          className="pointer-events-none fixed z-50 rounded-lg border border-gold/60 bg-panel/95 p-2.5 shadow-xl backdrop-blur-sm"
        >
          <div className="mb-1.5 border-b border-line/60 pb-1">
            <div className="flex items-center justify-between gap-1.5">
              <div className="truncate text-xs font-bold text-text">{inspected.displayName}</div>
              {inspectedCustomCount > 0 && (
                <span className="shrink-0 rounded bg-hydro/20 px-1 py-0.5 text-[9px] font-bold text-hydro">
                  {t('rules.badge.condCount', { count: inspectedCustomCount })}
                </span>
              )}
            </div>
            <div className="text-[10px] text-muted">
              {t('match.roster3v3.teammateOwnershipTitle')}
            </div>
          </div>
          <ul className="space-y-1">
            {inspectedRows.map((row) => {
              const rowCost =
                row.constellation !== null
                  ? calcCharacterCost(
                      inspectedLookupSlug,
                      row.constellation,
                      state.ruleset.costRules,
                    )
                  : null
              return (
                <li
                  key={row.slotIndex}
                  className="flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="min-w-0 truncate text-text">
                    <span className="mr-1 font-mono text-[10px] font-bold text-muted">
                      P{row.slotIndex + 1}
                    </span>
                    {row.name}
                  </span>
                  <span
                    className={cn(
                      'shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold',
                      row.constellation !== null
                        ? 'bg-success/15 text-success'
                        : 'bg-danger/15 text-danger',
                    )}
                  >
                    {row.constellation !== null && rowCost !== null
                      ? `C${row.constellation} · ${formatCost(rowCost)} cost`
                      : t('match.slot.notOwned')}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
