import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { ElementIcon } from '@/components/ui/ElementIcon'
import { ELEMENTS, type Element, type Rarity } from '@/domain/character'
import { CHARACTER_BY_SLUG } from '@/domain/characters'
import { calcCharacterCost, formatCost, getCharacterCustomCosts } from '@/domain/cost'
import type { CostRules } from '@/domain/ruleset'
import { isTravelerGenderSlug, resolveCharacterForOwned } from '@/domain/traveler'
import { getCharacterName, getElementLabel, getIntlLocale, matchesCharacterQuery, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { SideOwnedChar } from '@/services'

interface Props {
  costRules: CostRules
  ownedCharacters: Record<string, SideOwnedChar>
  pickedSlugs?: Set<string>
  bannedSlugs?: Set<string>
  onAddToSimulator?: (characterSlug: string, constellation: number) => void
}

type SortMode = 'cost_desc' | 'cost_asc' | 'name'

export function PlayerInventoryCostTable({
  costRules,
  ownedCharacters,
  pickedSlugs,
  bannedSlugs,
  onAddToSimulator,
}: Props) {
  const { t, locale } = useT()
  const intlLocale = getIntlLocale(locale)
  const [query, setQuery] = useState('')
  const [element, setElement] = useState<Element | null>(null)
  const [rarity, setRarity] = useState<Rarity | null>(null)
  const [onlyPicked, setOnlyPicked] = useState(false)
  const [sortMode, setSortMode] = useState<SortMode>('cost_desc')

  const hasPickedFilter = Boolean(pickedSlugs && pickedSlugs.size > 0)

  const rows = useMemo(() => {
    const trimmed = query.trim()
    const items = Object.values(ownedCharacters)
      .map((entry) => {
        const isGenericTraveler = isTravelerGenderSlug(entry.slug)
        const calcSlug = isGenericTraveler ? 'traveler-anemo' : entry.slug
        const char =
          CHARACTER_BY_SLUG.get(entry.slug) ??
          resolveCharacterForOwned(calcSlug, ownedCharacters) ??
          null
        if (!char) return null
        const displayName = isGenericTraveler ? t('traveler.name') : getCharacterName(char, locale)
        const cost = calcCharacterCost(calcSlug, entry.constellation, costRules)
        const customRules = getCharacterCustomCosts(calcSlug, costRules)
        const isPicked = Boolean(pickedSlugs?.has(entry.slug) || (isGenericTraveler && pickedSlugs && [...pickedSlugs].some((s) => s.startsWith('traveler-'))))
        const isBanned = Boolean(bannedSlugs?.has(entry.slug) || (isGenericTraveler && bannedSlugs && [...bannedSlugs].some((s) => s.startsWith('traveler-'))))
        return {
          entry,
          calcSlug,
          char,
          displayName,
          cost,
          customRules,
          isPicked,
          isBanned,
          isGenericTraveler,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .filter((item) => {
        if (trimmed && !matchesCharacterQuery(item.char, trimmed) && !item.displayName.toLowerCase().includes(trimmed.toLowerCase())) {
          return false
        }
        if (element && !item.isGenericTraveler && item.char.element !== element) return false
        if (rarity && item.char.rarity !== rarity) return false
        if (onlyPicked && !item.isPicked) return false
        return true
      })

    return items.sort((a, b) => {
      if (sortMode === 'name') return a.displayName.localeCompare(b.displayName, intlLocale)
      if (sortMode === 'cost_asc') {
        if (a.cost !== b.cost) return a.cost - b.cost
        return a.displayName.localeCompare(b.displayName, intlLocale)
      }
      if (b.cost !== a.cost) return b.cost - a.cost
      if (b.char.rarity !== a.char.rarity) return b.char.rarity - a.char.rarity
      return a.displayName.localeCompare(b.displayName, intlLocale)
    })
  }, [ownedCharacters, costRules, pickedSlugs, bannedSlugs, query, element, rarity, onlyPicked, sortMode, locale, intlLocale, t])

  const totalOwned = Object.keys(ownedCharacters).length
  const totalCostSum = useMemo(
    () => rows.reduce((sum, r) => sum + r.cost, 0),
    [rows],
  )

  if (totalOwned === 0) {
    return (
      <div className="rounded-lg border border-line bg-bg/40 p-6 text-center text-sm text-muted">
        {t('cost.table.emptyInventory')}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('rules.searchChar')}
          className="h-9 min-w-44 flex-1 rounded-lg border border-line bg-bg/60 px-3 text-sm text-text focus:border-gold focus:outline-none"
        />
        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SortMode)}
          aria-label={t('rules.sortLabel')}
          className="h-9 rounded-lg border border-line bg-bg/60 px-2.5 text-xs text-text focus:border-gold focus:outline-none"
        >
          <option value="cost_desc">{t('cost.table.sortCostDesc')}</option>
          <option value="cost_asc">{t('cost.table.sortCostAsc')}</option>
          <option value="name">{t('rules.sort.nameAsc')}</option>
        </select>
        {([5, 4] as Rarity[]).map((r) => (
          <Chip key={r} active={rarity === r} onClick={() => setRarity((cur) => (cur === r ? null : r))}>
            {r}★
          </Chip>
        ))}
        {hasPickedFilter && (
          <Chip active={onlyPicked} onClick={() => setOnlyPicked((v) => !v)}>
            {t('cost.table.onlyPicked')}
          </Chip>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Chip active={element === null} onClick={() => setElement(null)}>
          {t('match.roster.allElements')}
        </Chip>
        {ELEMENTS.map((el) => (
          <Chip key={el} active={element === el} onClick={() => setElement((cur) => (cur === el ? null : el))}>
            <ElementIcon element={el} className="size-3.5" />
            {getElementLabel(el, locale)}
          </Chip>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>{t('cost.table.showingCount', { count: rows.length, total: totalOwned })}</span>
        <span>
          {t('cost.table.sumVisibleLabel')}{' '}
          <strong className="font-mono text-gold-strong">{formatCost(totalCostSum)} cost</strong>
        </span>
      </div>

      <div className="max-h-[26rem] overflow-auto rounded-lg border border-line">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="sticky top-0 z-10 bg-panel-2 text-xs text-muted">
            <tr>
              <th className="px-3 py-2">{t('cost.table.colChar')}</th>
              <th className="px-2 py-2 text-center">{t('cost.table.colConst')}</th>
              <th className="px-2 py-2 text-center">{t('rules.table.cost')}</th>
              <th className="hidden px-2 py-2 sm:table-cell">{t('cost.table.colNotes')}</th>
              {onAddToSimulator && (
                <th className="px-2 py-2 text-right">{t('rules.table.actions')}</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-line/50">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={onAddToSimulator ? 5 : 4} className="px-3 py-6 text-center text-muted">
                  {t('match.roster.empty')}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.entry.slug}
                  className={cn(
                    row.isBanned && 'bg-danger/5 opacity-70',
                    !row.isBanned && row.isPicked && 'bg-hydro/5',
                  )}
                >
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <img
                        src={row.char.icon}
                        alt=""
                        loading="lazy"
                        className="size-8 shrink-0 rounded-md object-cover"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-semibold text-text">{row.displayName}</span>
                          {!row.isGenericTraveler && row.char.element && (
                            <ElementIcon element={row.char.element} className="size-3.5 shrink-0" />
                          )}
                          <span className="text-[11px] text-muted">{row.char.rarity}★</span>
                          {row.isPicked && (
                            <span className="rounded bg-hydro/20 px-1.5 py-0.5 text-[10px] font-bold text-hydro">
                              PICK
                            </span>
                          )}
                          {row.isBanned && (
                            <span className="rounded bg-danger/20 px-1.5 py-0.5 text-[10px] font-bold text-danger">
                              BAN
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2 text-center font-mono text-xs">
                    <span className="rounded bg-bg/70 px-1.5 py-0.5 font-bold text-text">
                      Lv{row.entry.level} | C{row.entry.constellation}
                    </span>
                  </td>
                  <td className="px-2 py-2 text-center font-mono">
                    <span
                      className={cn(
                        'font-extrabold',
                        row.cost > 0 ? 'text-gold-strong' : 'text-muted/70',
                      )}
                    >
                      {formatCost(row.cost)}
                    </span>
                  </td>
                  <td className="hidden px-2 py-2 text-[11px] sm:table-cell">
                    {row.customRules.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {row.customRules.map((cc) => (
                          <span
                            key={cc.id}
                            title={cc.note}
                            className="rounded border border-hydro/35 bg-hydro/10 px-1.5 py-0.5 text-hydro"
                          >
                            {t('rules.badge.custom')}: {cc.note} (C{row.entry.constellation}: {formatCost(cc.costs[row.entry.constellation] ?? 0)})
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-muted/50">—</span>
                    )}
                  </td>
                  {onAddToSimulator && (
                    <td className="px-2 py-2 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onAddToSimulator(row.calcSlug, row.entry.constellation)}
                      >
                        {t('cost.table.addToSim')}
                      </Button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
