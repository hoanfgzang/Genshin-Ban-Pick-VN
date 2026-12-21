import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { ElementIcon } from '@/components/ui/ElementIcon'
import { Segmented } from '@/components/ui/Segmented'
import { ELEMENTS, WEAPONS, type Rarity } from '@/domain/character'
import { getElementLabel, getWeaponTypeLabel, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import {
  DEFAULT_FILTER,
  isFilterActive,
  type InventoryFilter,
  type OwnershipFilter,
  type SortKey,
} from './filter'

interface Props {
  filter: InventoryFilter
  onChange: (f: InventoryFilter) => void
}

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v]
}

export function InventoryFilters({ filter, onChange }: Props) {
  const { locale, t } = useT()
  const [open, setOpen] = useState(false)
  const [searchText, setSearchText] = useState(filter.q)
  const isComposingRef = useRef(false)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    if (!isComposingRef.current) {
      setSearchText(filter.q)
    }
  }, [filter.q])

  useEffect(() => () => clearTimeout(debounceTimerRef.current), [])

  const set = (patch: Partial<InventoryFilter>) => onChange({ ...filter, ...patch })

  const commitQuery = (nextQ: string, immediate = false) => {
    clearTimeout(debounceTimerRef.current)
    if (immediate) {
      onChange({ ...filter, q: nextQ })
      return
    }
    debounceTimerRef.current = setTimeout(() => {
      onChange({ ...filter, q: nextQ })
    }, 150)
  }
  const activeCount =
    filter.elements.length +
    filter.weapons.length +
    filter.rarities.length +
    (filter.ownership !== 'all' ? 1 : 0)

  const ownOptions: { value: OwnershipFilter; label: string }[] = [
    { value: 'all', label: t('inventory.own.all') },
    { value: 'owned', label: t('inventory.own.owned') },
    { value: 'missing', label: t('inventory.own.missing') },
  ]

  const sortOptions: { value: SortKey; label: string }[] = [
    { value: 'rarity', label: t('inventory.sort.rarity') },
    { value: 'name', label: t('inventory.sort.name') },
    { value: 'element', label: t('inventory.sort.element') },
    { value: 'cost', label: t('inventory.sort.cost') },
    { value: 'constellation', label: t('inventory.sort.constellation') },
    { value: 'level', label: t('inventory.sort.level') },
    { value: 'release', label: t('inventory.sort.release') },
  ]

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-44 flex-1">
          <svg
            viewBox="0 0 24 24"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={searchText}
            onCompositionStart={() => {
              isComposingRef.current = true
              clearTimeout(debounceTimerRef.current)
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false
              const val = e.currentTarget.value
              setSearchText(val)
              commitQuery(val, true)
            }}
            onChange={(e) => {
              const val = e.target.value
              setSearchText(val)
              if (!isComposingRef.current) {
                commitQuery(val)
              }
            }}
            placeholder={t('inventory.searchPlaceholder')}
            aria-label={t('inventory.searchAria')}
            className="h-10 w-full rounded-lg border border-line bg-bg/60 pr-3 pl-9 text-sm focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
          />
        </div>

        <Button
          size="md"
          variant={open || activeCount > 0 ? 'secondary' : 'ghost'}
          className="md:hidden"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {t('inventory.filterBtn')}
          {activeCount > 0 ? ` (${activeCount})` : ''}
        </Button>

        <div
          className={cn(
            'w-full flex-wrap items-center gap-2.5 md:w-auto',
            open ? 'flex' : 'hidden md:flex',
          )}
        >
          <Segmented
            label={t('inventory.ownAria')}
            size="sm"
            value={filter.ownership}
            options={ownOptions}
            onChange={(ownership) => set({ ownership })}
          />
          <label className="flex items-center gap-2 text-sm text-muted">
            {t('inventory.sortLabel')}
            <select
              value={filter.sort}
              onChange={(e) => set({ sort: e.target.value as SortKey })}
              className="h-9 cursor-pointer rounded-lg border border-line bg-bg/60 px-2 text-sm text-text focus:border-gold focus:outline-none"
            >
              {sortOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div
        className={cn('flex-wrap items-center gap-2', open ? 'flex' : 'hidden md:flex')}
        role="group"
        aria-label={t('inventory.groupFilterAria')}
      >
        {ELEMENTS.map((el) => (
          <Chip
            key={el}
            active={filter.elements.includes(el)}
            onClick={() => set({ elements: toggle(filter.elements, el) })}
          >
            <ElementIcon element={el} className="size-3.5" />
            {getElementLabel(el, locale)}
          </Chip>
        ))}
        <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
        {([5, 4] as Rarity[]).map((r) => (
          <Chip
            key={r}
            active={filter.rarities.includes(r)}
            onClick={() => set({ rarities: toggle(filter.rarities, r) })}
          >
            <span className={r === 5 ? 'text-geo' : 'text-electro'}>★</span>
            {t('inventory.starLabel', { rarity: r })}
          </Chip>
        ))}
        <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
        {WEAPONS.map((w) => (
          <Chip
            key={w}
            active={filter.weapons.includes(w)}
            onClick={() => set({ weapons: toggle(filter.weapons, w) })}
          >
            {getWeaponTypeLabel(w, locale)}
          </Chip>
        ))}
        {isFilterActive(filter) && (
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_FILTER, sort: filter.sort })}
            className="ml-1 cursor-pointer text-xs text-gold underline-offset-2 hover:underline"
          >
            {t('inventory.clearFilters')}
          </button>
        )}
      </div>
    </div>
  )
}
