import { Fragment, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Dialog } from '@/components/ui/Dialog'
import { toast } from '@/components/ui/toast'
import { WEAPONS, type Character, type WeaponType } from '@/domain/character'
import { COST_CHARACTER_BY_SLUG, COST_CHARACTERS } from '@/domain/characters'
import { formatCost, getWeaponCustomCostMode, round2 } from '@/domain/cost'
import type { CostRules, WeaponCustomCost, WeaponCustomCostMode } from '@/domain/ruleset'
import { REFINEMENTS, type WeaponRarity } from '@/domain/weapon'
import { WEAPONS_LIST } from '@/domain/weapons'
import {
  getCharacterName,
  getElementLabel,
  getWeaponName,
  getWeaponTypeLabel,
  t as translateStatic,
  useT,
  type Locale,
} from '@/i18n'
import { cn } from '@/lib/cn'
import {
  downloadCsvFile,
  exportWeaponCostCsv,
  parseWeaponCostCsv,
  slugifyFilePart,
  type WeaponCsvParseStats,
} from './costCsv'
import { filterAndSortWeapons, type WeaponCostSortKey } from './costTableUtils'

interface Props {
  costRules: CostRules
  rulesetName?: string
  onChange: (next: CostRules) => void
}

const CONSTELLATIONS = [0, 1, 2, 3, 4, 5, 6] as const

type SignatureInputMode = 'from_constellation' | 'per_constellation'

interface SignatureUiState {
  inputMode: SignatureInputMode
  fromC: number
}

const CHARACTERS_BY_WEAPON: Readonly<Record<WeaponType, readonly Character[]>> = {
  sword: COST_CHARACTERS.filter((c) => c.weapon === 'sword'),
  claymore: COST_CHARACTERS.filter((c) => c.weapon === 'claymore'),
  polearm: COST_CHARACTERS.filter((c) => c.weapon === 'polearm'),
  bow: COST_CHARACTERS.filter((c) => c.weapon === 'bow'),
  catalyst: COST_CHARACTERS.filter((c) => c.weapon === 'catalyst'),
}

function defaultSignatureNote(
  characterSlug: string | null | undefined,
  locale?: Locale,
): string {
  if (!characterSlug) return ''
  const char = COST_CHARACTER_BY_SLUG.get(characterSlug)
  const name = char ? getCharacterName(char, locale) : characterSlug
  return `${translateStatic('rules.badge.signaturePrefix', undefined, locale)} ${name}`
}

function detectSignatureUiState(
  costs: readonly number[] | null | undefined,
  baseCost: number,
): { inputMode: SignatureInputMode; fromC: number; targetCost: number } {
  const b = round2(baseCost)
  if (!costs || costs.length !== 7) {
    return { inputMode: 'from_constellation', fromC: 1, targetCost: b }
  }
  const rounded = costs.map((v) => round2(v))
  if (rounded.every((v) => v === rounded[0])) {
    return rounded[0] === b
      ? { inputMode: 'from_constellation', fromC: 1, targetCost: b }
      : { inputMode: 'from_constellation', fromC: 0, targetCost: rounded[0] }
  }
  const firstDiff = rounded.findIndex((v) => v !== b)
  if (firstDiff >= 0) {
    const target = rounded[firstDiff]
    const matchesStep = rounded.every((v, idx) => (idx < firstDiff ? v === b : v === target))
    if (matchesStep) {
      return { inputMode: 'from_constellation', fromC: firstDiff, targetCost: target }
    }
  }
  return { inputMode: 'per_constellation', fromC: 1, targetCost: rounded[6] ?? b }
}

function buildStepConstellationCosts(baseCost: number, fromC: number, targetCost: number): number[] {
  const b = round2(Math.max(0, baseCost))
  const t = round2(Math.max(0, targetCost))
  return CONSTELLATIONS.map((c) => (c < fromC ? b : t))
}

function formatSignatureRange(costs: readonly number[] | null | undefined, fallback: number): string {
  if (!costs || costs.length !== 7) return formatCost(fallback)
  const min = Math.min(...costs)
  const max = Math.max(...costs)
  return round2(min) === round2(max) ? formatCost(min) : `${formatCost(min)}–${formatCost(max)}`
}

function nextWeaponCustomId(existing: readonly WeaponCustomCost[]): string {
  const used = new Set(existing.map((item) => item.id))
  let idx = existing.length + 1
  while (used.has(`wc-${idx}`)) idx += 1
  return `wc-${idx}`
}

export function WeaponCostOverrides({ costRules, rulesetName = 'bo-luat', onChange }: Props) {
  const { locale, intlLocale, t } = useT()
  const [query, setQuery] = useState('')
  const [weaponType, setWeaponType] = useState<WeaponType | null>(null)
  const [rarity, setRarity] = useState<WeaponRarity | null>(null)
  const [onlyOverridden, setOnlyOverridden] = useState(false)
  const [onlyCustom, setOnlyCustom] = useState(false)
  const [sort, setSort] = useState<WeaponCostSortKey>('default')
  const [sigUiByKey, setSigUiByKey] = useState<Record<string, SignatureUiState>>({})

  const sortOptions: ReadonlyArray<{ value: WeaponCostSortKey; label: string }> = [
    { value: 'default', label: t('rules.sort.default') },
    { value: 'name_asc', label: t('rules.sort.nameAsc') },
    { value: 'name_desc', label: t('rules.sort.nameDesc') },
    { value: 'rarity', label: t('rules.sort.rarity') },
    { value: 'weaponType', label: t('rules.sort.weaponType') },
  ]

  const fileRef = useRef<HTMLInputElement>(null)
  const [pendingCsv, setPendingCsv] = useState<{
    nextCostOverrides: Record<string, number>
    nextRefOverrides: Record<string, number[]>
    nextCustomCosts: Record<string, WeaponCustomCost[]>
    stats: WeaponCsvParseStats
  } | null>(null)

  const customMap = useMemo(
    () => costRules.weaponCustomCosts ?? {},
    [costRules.weaponCustomCosts],
  )

  const customTotalCount = useMemo(
    () => Object.values(customMap).reduce((sum, list) => sum + list.length, 0),
    [customMap],
  )

  const overriddenCount = useMemo(
    () =>
      WEAPONS_LIST.filter(
        (w) =>
          w.slug in costRules.weaponCostOverrides ||
          w.slug in costRules.weaponRefinementOverrides ||
          (customMap[w.slug]?.length ?? 0) > 0,
      ).length,
    [costRules.weaponCostOverrides, costRules.weaponRefinementOverrides, customMap],
  )

  const filtered = useMemo(
    () =>
      filterAndSortWeapons(
        WEAPONS_LIST,
        costRules,
        {
          query,
          weaponType,
          rarity,
          onlyOverridden,
          onlyCustom,
          sort,
        },
        locale,
      ),
    [query, weaponType, rarity, onlyOverridden, onlyCustom, sort, costRules, locale],
  )

  const hasFilter = Boolean(query.trim() || weaponType || rarity || onlyOverridden || onlyCustom)

  const clearFilters = () => {
    setQuery('')
    setWeaponType(null)
    setRarity(null)
    setOnlyOverridden(false)
    setOnlyCustom(false)
  }

  const updateBaseCost = (slug: string, prevBaseCost: number, val: number) => {
    const existingCustom = customMap[slug]
    let nextWeaponCustomCosts = costRules.weaponCustomCosts
    if (existingCustom && existingCustom.length > 0) {
      let changed = false
      const updatedList = existingCustom.map((item) => {
        if (
          getWeaponCustomCostMode(item) !== 'signature' ||
          !item.constellationCosts ||
          item.constellationCosts.length !== 7
        ) {
          return item
        }
        const key = `${slug}:${item.id}`
        const detected = detectSignatureUiState(item.constellationCosts, prevBaseCost)
        const ui = sigUiByKey[key] ?? { inputMode: detected.inputMode, fromC: detected.fromC }
        if (ui.inputMode !== 'from_constellation' || ui.fromC <= 0) return item
        const oldBase = round2(prevBaseCost)
        const preMatchesOldBase = item.constellationCosts
          .slice(0, ui.fromC)
          .every((v) => round2(v) === oldBase)
        if (!preMatchesOldBase) return item
        const nextCosts = item.constellationCosts.map((v, idx) =>
          idx < ui.fromC ? round2(val) : v,
        )
        changed = true
        return { ...item, cost: nextCosts[0], constellationCosts: nextCosts }
      })
      if (changed) {
        nextWeaponCustomCosts = {
          ...customMap,
          [slug]: updatedList,
        }
      }
    }
    onChange({
      ...costRules,
      weaponCostOverrides: {
        ...costRules.weaponCostOverrides,
        [slug]: val,
      },
      weaponCustomCosts: nextWeaponCustomCosts,
    })
  }

  const updateRefinementCell = (slug: string, baseDefaults: number[], rIdx: number, val: number) => {
    const current = costRules.weaponRefinementOverrides[slug] ?? [...baseDefaults]
    const updated = current.map((old, i) => (i === rIdx ? val : old))
    onChange({
      ...costRules,
      weaponRefinementOverrides: {
        ...costRules.weaponRefinementOverrides,
        [slug]: updated,
      },
    })
  }

  const clearOverride = (slug: string) => {
    const nextCost = { ...costRules.weaponCostOverrides }
    const nextRef = { ...costRules.weaponRefinementOverrides }
    delete nextCost[slug]
    delete nextRef[slug]
    onChange({
      ...costRules,
      weaponCostOverrides: nextCost,
      weaponRefinementOverrides: nextRef,
    })
  }

  const addCustomCost = (slug: string, baseCost: number, baseRef: readonly number[]) => {
    const existing = customMap[slug] ?? []
    const cleanBase = round2(Math.max(0, baseCost))
    const id = nextWeaponCustomId(existing)
    const nextItem: WeaponCustomCost = {
      id,
      mode: 'signature',
      cost: cleanBase,
      refinementSeconds: baseRef.slice(0, 5).map((v) => Math.max(0, v)),
      note: '',
      characterSlug: '',
      constellationCosts: Array.from({ length: 7 }, () => cleanBase),
    }
    setSigUiByKey((prev) => ({
      ...prev,
      [`${slug}:${id}`]: { inputMode: 'from_constellation', fromC: 1 },
    }))
    onChange({
      ...costRules,
      weaponCustomCosts: {
        ...customMap,
        [slug]: [...existing, nextItem],
      },
    })
  }

  const updateCustomItem = (
    slug: string,
    id: string,
    updater: (item: WeaponCustomCost) => WeaponCustomCost,
  ) => {
    const existing = customMap[slug] ?? []
    onChange({
      ...costRules,
      weaponCustomCosts: {
        ...customMap,
        [slug]: existing.map((item) => (item.id === id ? updater(item) : item)),
      },
    })
  }

  const updateCustomMode = (
    slug: string,
    id: string,
    nextMode: WeaponCustomCostMode,
    baseCost: number,
  ) => {
    const cleanBase = round2(Math.max(0, baseCost))
    if (nextMode === 'signature') {
      setSigUiByKey((prev) => ({
        ...prev,
        [`${slug}:${id}`]: { inputMode: 'from_constellation', fromC: 1 },
      }))
      updateCustomItem(slug, id, (item) => {
        const costs =
          item.constellationCosts && item.constellationCosts.length === 7
            ? item.constellationCosts
            : Array.from({ length: 7 }, () => cleanBase)
        return {
          ...item,
          mode: 'signature',
          cost: costs[0] ?? cleanBase,
          characterSlug: item.characterSlug ?? '',
          constellationCosts: costs,
        }
      })
    } else {
      updateCustomItem(slug, id, (item) => ({
        ...item,
        mode: 'other',
        cost: round2(Math.max(0, item.constellationCosts?.[0] ?? item.cost ?? cleanBase)),
        characterSlug: null,
        constellationCosts: null,
      }))
    }
  }

  const updateSignatureCharacter = (slug: string, id: string, nextCharSlug: string) => {
    updateCustomItem(slug, id, (item) => {
      const prevAuto = defaultSignatureNote(item.characterSlug, locale)
      const nextAuto = defaultSignatureNote(nextCharSlug, locale)
      const trimmed = item.note.trim()
      const shouldAutoFill = !trimmed || (Boolean(prevAuto) && trimmed === prevAuto)
      return {
        ...item,
        characterSlug: nextCharSlug,
        note: shouldAutoFill ? nextAuto : item.note,
      }
    })
  }

  const updateSignatureConstellationCosts = (slug: string, id: string, nextCosts: number[]) => {
    const cleaned = nextCosts.slice(0, 7).map((v) => round2(Math.max(0, v)))
    updateCustomItem(slug, id, (item) => ({
      ...item,
      cost: cleaned[0] ?? 0,
      constellationCosts: cleaned,
    }))
  }

  const updateCustomNote = (slug: string, id: string, note: string) => {
    updateCustomItem(slug, id, (item) => ({ ...item, note }))
  }

  const updateCustomCostValue = (slug: string, id: string, cost: number) => {
    updateCustomItem(slug, id, (item) => ({ ...item, cost }))
  }

  const updateCustomRefCell = (slug: string, id: string, rIdx: number, val: number) => {
    updateCustomItem(slug, id, (item) => ({
      ...item,
      refinementSeconds: item.refinementSeconds.map((old, i) => (i === rIdx ? val : old)),
    }))
  }

  const removeCustomCost = (slug: string, id: string) => {
    const existing = customMap[slug] ?? []
    const remaining = existing.filter((item) => item.id !== id)
    const nextMap = { ...customMap }
    if (remaining.length > 0) {
      nextMap[slug] = remaining
    } else {
      delete nextMap[slug]
    }
    setSigUiByKey((prev) => {
      const copy = { ...prev }
      delete copy[`${slug}:${id}`]
      return copy
    })
    onChange({
      ...costRules,
      weaponCustomCosts: nextMap,
    })
  }

  const handleExportCsv = () => {
    const target = filtered.length > 0 ? filtered : WEAPONS_LIST
    const csv = exportWeaponCostCsv(target, costRules, locale)
    downloadCsvFile(`cost-vu-khi-${slugifyFilePart(rulesetName)}.csv`, csv)
    toast.success(t('rules.csv.exportedWeaponsToast', { count: target.length }))
  }

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return
    const text = await file.text()
    if (fileRef.current) fileRef.current.value = ''
    const result = parseWeaponCostCsv(text, costRules)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    setPendingCsv({
      nextCostOverrides: result.nextCostOverrides,
      nextRefOverrides: result.nextRefOverrides,
      nextCustomCosts: result.nextCustomCosts,
      stats: result.stats,
    })
  }

  const applyPendingCsv = () => {
    if (!pendingCsv) return
    onChange({
      ...costRules,
      weaponCostOverrides: pendingCsv.nextCostOverrides,
      weaponRefinementOverrides: pendingCsv.nextRefOverrides,
      weaponCustomCosts: pendingCsv.nextCustomCosts,
    })
    setPendingCsv(null)
    toast.success(t('rules.csv.importedWeaponsToast'))
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('rules.searchWeapon')}
          className="h-9 w-full max-w-xs rounded-lg border border-line bg-bg/60 px-3 text-sm text-text focus:border-gold focus:outline-none"
        />
        <label className="flex items-center gap-1.5 text-xs text-muted">
          <span>{t('rules.sortLabel')}</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as WeaponCostSortKey)}
            className="h-9 cursor-pointer rounded-lg border border-line bg-bg/60 px-2.5 text-xs text-text focus:border-gold focus:outline-none"
          >
            {sortOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        {([5, 4] as const).map((r) => (
          <Chip key={r} active={rarity === r} onClick={() => setRarity((cur) => (cur === r ? null : r))}>
            {r}★
          </Chip>
        ))}
        {WEAPONS.map((wt) => (
          <Chip
            key={wt}
            active={weaponType === wt}
            onClick={() => setWeaponType((cur) => (cur === wt ? null : wt))}
          >
            {getWeaponTypeLabel(wt, locale)}
          </Chip>
        ))}
        <Chip active={onlyOverridden} onClick={() => setOnlyOverridden((v) => !v)}>
          {t('rules.filter.customized', { count: overriddenCount })}
        </Chip>
        <Chip active={onlyCustom} onClick={() => setOnlyCustom((v) => !v)}>
          {t('rules.filter.hasCustom', { count: customTotalCount })}
        </Chip>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {hasFilter && (
            <button
              type="button"
              onClick={clearFilters}
              className="cursor-pointer text-xs font-medium text-gold underline-offset-2 hover:underline"
            >
              {t('rules.filter.clear')}
            </button>
          )}
          <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
            {t('rules.csv.importBtn')}
          </Button>
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            {t('rules.csv.exportBtn')}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            aria-label={t('rules.csv.chooseWeaponAria')}
            onChange={(e) => void handleImportFile(e.target.files?.[0])}
          />
        </div>
      </div>

      <p className="text-xs text-muted">
        {t('rules.weaponOv.helpBefore')} <strong className="text-text">+ Custom</strong>{' '}
        {t('rules.weaponOv.helpMid1')}{' '}
        <strong className="text-gold-strong">{t('rules.weaponOv.helpSig')}</strong>{' '}
        {t('rules.weaponOv.helpMid2')}{' '}
        <strong className="text-hydro">{t('common.other')}</strong>.
      </p>

      <div className="max-h-[30rem] overflow-auto rounded-lg border border-line">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 z-10 bg-panel-2 text-muted">
            <tr>
              <th className="px-3 py-2">{t('rules.table.weapon', { count: filtered.length })}</th>
              <th className="px-1.5 py-2 text-center">{t('rules.table.cost')}</th>
              {REFINEMENTS.map((r) => (
                <th key={r} className="px-1.5 py-2 text-center">
                  R{r} (s)
                </th>
              ))}
              <th className="px-2 py-2 text-right">{t('rules.table.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/50">
            {filtered.map((w) => {
              const defaultCost =
                w.rarity === 5 ? costRules.defaultWeapon5Cost : costRules.defaultWeapon4Cost
              const defaultRef =
                w.rarity === 5
                  ? costRules.defaultWeapon5RefinementSeconds
                  : costRules.defaultWeapon4RefinementSeconds
              const hasCostOverride = w.slug in costRules.weaponCostOverrides
              const hasRefOverride = w.slug in costRules.weaponRefinementOverrides
              const customItems = customMap[w.slug] ?? []
              const isBaseOverridden = hasCostOverride || hasRefOverride
              const costValue = costRules.weaponCostOverrides[w.slug] ?? defaultCost
              const refValues = costRules.weaponRefinementOverrides[w.slug] ?? defaultRef
              const weaponDisplay = getWeaponName(w, locale)

              return (
                <Fragment key={w.slug}>
                  <tr className={isBaseOverridden || customItems.length > 0 ? 'bg-gold/5' : undefined}>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-2">
                        <img src={w.icon} alt="" className="size-7 rounded bg-bg/60 object-contain" loading="lazy" />
                        <span className="font-medium text-text">{weaponDisplay}</span>
                        <span className="text-muted">
                          {w.rarity}★ · {getWeaponTypeLabel(w.weaponType, locale)}
                        </span>
                        {customItems.length > 0 && (
                          <span className="rounded bg-hydro/20 px-1.5 py-0.5 text-[10px] font-bold text-hydro">
                            {t('rules.badge.condCount', { count: customItems.length })}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-1 py-1.5 text-center">
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={costValue}
                        onChange={(e) =>
                          updateBaseCost(
                            w.slug,
                            costValue,
                            Math.max(0, Number(e.target.value) || 0),
                          )
                        }
                        className="h-7 w-14 rounded border border-gold/40 bg-bg/70 px-1 text-center font-mono text-xs text-gold-strong focus:border-gold focus:outline-none"
                      />
                    </td>
                    {REFINEMENTS.map((r, rIdx) => (
                      <td key={r} className="px-1 py-1.5 text-center">
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={refValues[rIdx] ?? 0}
                          onChange={(e) =>
                            updateRefinementCell(
                              w.slug,
                              defaultRef,
                              rIdx,
                              Math.max(0, Number(e.target.value) || 0),
                            )
                          }
                          className="h-7 w-14 rounded border border-line bg-bg/70 px-1 text-center font-mono text-xs text-text focus:border-gold focus:outline-none"
                        />
                      </td>
                    ))}
                    <td className="px-2 py-1.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => addCustomCost(w.slug, costValue, refValues)}
                          title={t('rules.charOv.addCustomTitle')}
                        >
                          + Custom
                        </Button>
                        {isBaseOverridden ? (
                          <Button size="sm" variant="ghost" onClick={() => clearOverride(w.slug)}>
                            {t('rules.defaultBadge')}
                          </Button>
                        ) : (
                          <span className="px-1 text-[11px] text-muted/60">
                            {t('rules.defaultBadge')}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>

                  {customItems.map((wc) => {
                    const mode = getWeaponCustomCostMode(wc)
                    const isSig = mode === 'signature'
                    const rowKey = `${w.slug}:${wc.id}`
                    const sigCosts =
                      wc.constellationCosts && wc.constellationCosts.length === 7
                        ? wc.constellationCosts
                        : Array.from({ length: 7 }, () => round2(costValue))
                    const detected = detectSignatureUiState(sigCosts, costValue)
                    const uiState: SignatureUiState = sigUiByKey[rowKey] ?? {
                      inputMode: detected.inputMode,
                      fromC: detected.fromC,
                    }
                    const currentTargetCost = sigCosts[uiState.fromC] ?? costValue
                    const weaponChars = [...CHARACTERS_BY_WEAPON[w.weaponType]].sort((a, b) =>
                      getCharacterName(a, locale).localeCompare(getCharacterName(b, locale), intlLocale),
                    )
                    const usedSigChars = new Set(
                      customItems
                        .filter(
                          (other) =>
                            other.id !== wc.id &&
                            getWeaponCustomCostMode(other) === 'signature' &&
                            Boolean(other.characterSlug),
                        )
                        .map((other) => other.characterSlug as string),
                    )

                    return (
                      <tr
                        key={`${w.slug}-${wc.id}`}
                        className={isSig ? 'bg-gold/8' : 'bg-hydro/5'}
                      >
                        <td className="py-2 pr-2 pl-6 align-top">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={cn(
                                  'text-[10px] font-bold uppercase tracking-wide',
                                  isSig ? 'text-gold-strong' : 'text-hydro',
                                )}
                              >
                                ↳ Custom Cost:
                              </span>
                              <select
                                aria-label={t('rules.weaponOv.modeAria', { weapon: weaponDisplay })}
                                value={mode}
                                onChange={(e) =>
                                  updateCustomMode(
                                    w.slug,
                                    wc.id,
                                    e.target.value as WeaponCustomCostMode,
                                    costValue,
                                  )
                                }
                                className={cn(
                                  'h-7 cursor-pointer rounded border bg-bg/90 px-2 text-xs font-semibold text-text focus:border-gold focus:outline-none',
                                  isSig ? 'border-gold/50' : 'border-hydro/40',
                                )}
                              >
                                <option value="signature">{t('rules.weaponOv.modeSignature')}</option>
                                <option value="other">{t('rules.weaponOv.modeOther')}</option>
                              </select>
                            </div>

                            {isSig ? (
                              <>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <select
                                    aria-label={t('rules.weaponOv.sigCharAria', { weapon: weaponDisplay })}
                                    value={wc.characterSlug ?? ''}
                                    onChange={(e) =>
                                      updateSignatureCharacter(w.slug, wc.id, e.target.value)
                                    }
                                    className="h-7 min-w-44 cursor-pointer rounded border border-gold/50 bg-bg/90 px-2 text-xs text-text focus:border-gold focus:outline-none"
                                  >
                                    <option value="">{t('rules.weaponOv.sigCharPlaceholder')}</option>
                                    {weaponChars.map((c) => {
                                      const taken = usedSigChars.has(c.slug)
                                      return (
                                        <option key={c.slug} value={c.slug} disabled={taken}>
                                          {getCharacterName(c, locale)} ({c.rarity}★
                                          {c.element ? ` · ${getElementLabel(c.element, locale)}` : ''})
                                          {taken ? t('rules.weaponOv.sigCharUsed') : ''}
                                        </option>
                                      )
                                    })}
                                  </select>
                                  <input
                                    type="text"
                                    value={wc.note}
                                    maxLength={300}
                                    onChange={(e) => updateCustomNote(w.slug, wc.id, e.target.value)}
                                    placeholder={
                                      wc.characterSlug
                                        ? t('rules.weaponOv.sigNotePlaceholderWithChar', {
                                            note: defaultSignatureNote(wc.characterSlug, locale),
                                          })
                                        : t('rules.weaponOv.sigNotePlaceholderEmpty')
                                    }
                                    className="h-7 min-w-44 flex-1 rounded border border-gold/40 bg-bg/80 px-2 text-xs text-text placeholder:text-muted/70 focus:border-gold focus:outline-none"
                                  />
                                </div>

                                <div className="flex flex-col gap-1.5 rounded-md border border-gold/30 bg-bg/50 p-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold text-muted">
                                      {t('rules.weaponOv.sigFinalCostLabel')}
                                    </span>
                                    <div className="inline-flex rounded border border-line bg-bg/70 p-0.5 text-[11px]">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSigUiByKey((prev) => ({
                                            ...prev,
                                            [rowKey]: {
                                              inputMode: 'from_constellation',
                                              fromC: uiState.fromC,
                                            },
                                          }))
                                        }
                                        className={cn(
                                          'cursor-pointer rounded px-2 py-0.5 font-semibold transition',
                                          uiState.inputMode === 'from_constellation'
                                            ? 'bg-gold text-bg'
                                            : 'text-muted hover:text-text',
                                        )}
                                      >
                                        {t('rules.weaponOv.sigModeFrom')}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSigUiByKey((prev) => ({
                                            ...prev,
                                            [rowKey]: {
                                              inputMode: 'per_constellation',
                                              fromC: uiState.fromC,
                                            },
                                          }))
                                        }
                                        className={cn(
                                          'cursor-pointer rounded px-2 py-0.5 font-semibold transition',
                                          uiState.inputMode === 'per_constellation'
                                            ? 'bg-gold text-bg'
                                            : 'text-muted hover:text-text',
                                        )}
                                      >
                                        {t('rules.weaponOv.sigModePer')}
                                      </button>
                                    </div>
                                  </div>

                                  {uiState.inputMode === 'from_constellation' ? (
                                    <div className="flex flex-wrap items-center gap-2">
                                      <label className="flex items-center gap-1 text-[11px] text-muted">
                                        <span>{t('rules.weaponOv.sigApplyFrom')}</span>
                                        <select
                                          value={uiState.fromC}
                                          onChange={(e) => {
                                            const nextFrom = Math.max(
                                              0,
                                              Math.min(6, Number(e.target.value) || 0),
                                            )
                                            setSigUiByKey((prev) => ({
                                              ...prev,
                                              [rowKey]: {
                                                inputMode: 'from_constellation',
                                                fromC: nextFrom,
                                              },
                                            }))
                                            updateSignatureConstellationCosts(
                                              w.slug,
                                              wc.id,
                                              buildStepConstellationCosts(
                                                costValue,
                                                nextFrom,
                                                currentTargetCost,
                                              ),
                                            )
                                          }}
                                          className="h-7 cursor-pointer rounded border border-gold/40 bg-bg/90 px-1.5 font-mono text-xs font-semibold text-text focus:border-gold focus:outline-none"
                                        >
                                          {CONSTELLATIONS.map((c) => (
                                            <option key={c} value={c}>
                                              {t('rules.weaponOv.sigFromOption', { c })}
                                            </option>
                                          ))}
                                        </select>
                                      </label>
                                      <label className="flex items-center gap-1 text-[11px] text-muted">
                                        <span>{t('rules.weaponOv.sigFinalCostArrow')}</span>
                                        <input
                                          type="number"
                                          min={0}
                                          step="0.5"
                                          value={currentTargetCost}
                                          onChange={(e) => {
                                            const nextTarget = Math.max(
                                              0,
                                              Number(e.target.value) || 0,
                                            )
                                            updateSignatureConstellationCosts(
                                              w.slug,
                                              wc.id,
                                              buildStepConstellationCosts(
                                                costValue,
                                                uiState.fromC,
                                                nextTarget,
                                              ),
                                            )
                                          }}
                                          className="h-7 w-16 rounded border border-gold/50 bg-bg/90 px-1.5 text-center font-mono text-xs font-bold text-gold-strong focus:border-gold focus:outline-none"
                                        />
                                      </label>
                                      <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                                        {CONSTELLATIONS.map((c) => {
                                          const val = sigCosts[c] ?? 0
                                          const changed = round2(val) !== round2(costValue)
                                          return (
                                            <span
                                              key={c}
                                              className={cn(
                                                'rounded border px-1.5 py-0.5',
                                                changed
                                                  ? 'border-gold/50 bg-gold/15 font-bold text-gold-strong'
                                                  : 'border-line/70 bg-bg/60 text-muted',
                                              )}
                                            >
                                              C{c}:{formatCost(val)}
                                            </span>
                                          )
                                        })}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {CONSTELLATIONS.map((c) => (
                                        <label
                                          key={c}
                                          className="flex flex-col items-center gap-0.5 text-[10px] text-muted"
                                        >
                                          <span className="font-mono font-semibold">C{c}</span>
                                          <input
                                            type="number"
                                            min={0}
                                            step="0.5"
                                            value={sigCosts[c] ?? 0}
                                            onChange={(e) => {
                                              const nextVal = Math.max(
                                                0,
                                                Number(e.target.value) || 0,
                                              )
                                              const nextArr = sigCosts.map((old, idx) =>
                                                idx === c ? nextVal : old,
                                              )
                                              updateSignatureConstellationCosts(
                                                w.slug,
                                                wc.id,
                                                nextArr,
                                              )
                                            }}
                                            className={cn(
                                              'h-7 w-13 rounded border bg-bg/90 px-1 text-center font-mono text-xs focus:border-gold focus:outline-none',
                                              round2(sigCosts[c] ?? 0) !== round2(costValue)
                                                ? 'border-gold/60 font-bold text-gold-strong'
                                                : 'border-line text-text',
                                            )}
                                          />
                                        </label>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </>
                            ) : (
                              <input
                                type="text"
                                value={wc.note}
                                maxLength={300}
                                onChange={(e) => updateCustomNote(w.slug, wc.id, e.target.value)}
                                placeholder={t('rules.charOv.notePlaceholder')}
                                className="h-7 w-full min-w-52 rounded border border-hydro/40 bg-bg/80 px-2 text-xs text-text placeholder:text-muted/70 focus:border-gold focus:outline-none"
                              />
                            )}
                          </div>
                        </td>
                        <td className="px-1 py-2 text-center align-top">
                          {isSig ? (
                            <div
                              title={t('rules.weaponOv.sigRangeTooltip')}
                              className="inline-flex h-7 items-center justify-center rounded border border-gold/40 bg-gold/10 px-1.5 font-mono text-[11px] font-bold text-gold-strong"
                            >
                              {formatSignatureRange(sigCosts, costValue)}
                            </div>
                          ) : (
                            <input
                              type="number"
                              min={0}
                              step="0.5"
                              value={wc.cost}
                              onChange={(e) =>
                                updateCustomCostValue(
                                  w.slug,
                                  wc.id,
                                  Math.max(0, Number(e.target.value) || 0),
                                )
                              }
                              className="h-7 w-14 rounded border border-hydro/40 bg-bg/80 px-1 text-center font-mono text-xs text-gold-strong focus:border-gold focus:outline-none"
                            />
                          )}
                        </td>
                        {REFINEMENTS.map((r, rIdx) => (
                          <td key={r} className="px-1 py-2 text-center align-top">
                            <input
                              type="number"
                              min={0}
                              step="0.5"
                              value={wc.refinementSeconds[rIdx] ?? 0}
                              onChange={(e) =>
                                updateCustomRefCell(
                                  w.slug,
                                  wc.id,
                                  rIdx,
                                  Math.max(0, Number(e.target.value) || 0),
                                )
                              }
                              className={cn(
                                'h-7 w-14 rounded border bg-bg/80 px-1 text-center font-mono text-xs text-pyro focus:border-gold focus:outline-none',
                                isSig ? 'border-gold/40' : 'border-hydro/40',
                              )}
                            />
                          </td>
                        ))}
                        <td className="px-2 py-2 text-right align-top">
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => removeCustomCost(w.slug, wc.id)}
                          >
                            {t('common.delete')}
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </Fragment>
              )
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="py-8 text-center text-muted">
                  {t('rules.weaponOv.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Dialog
        open={Boolean(pendingCsv)}
        onOpenChange={(o) => !o && setPendingCsv(null)}
        title={t('rules.csv.confirmWeaponsTitle')}
        description={t('rules.csv.confirmWeaponsDesc')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingCsv(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" onClick={applyPendingCsv}>
              {t('rules.csv.applyBtn')}
            </Button>
          </>
        }
      >
        {pendingCsv && (
          <ul className="space-y-1.5 text-sm">
            <li>
              {t('rules.csv.matchedWeapons')} <strong>{pendingCsv.stats.matchedWeapons}</strong>
            </li>
            <li className="text-gold-strong">
              {t('rules.csv.overriddenCount', { count: pendingCsv.stats.overriddenCount })}
            </li>
            <li className="text-muted">
              {t('rules.csv.resetCount', { count: pendingCsv.stats.resetToDefaultCount })}
            </li>
            <li className="text-hydro">
              {t('rules.csv.customEntries', { count: pendingCsv.stats.customEntries })}
            </li>
            {pendingCsv.stats.unknownRows.length > 0 && (
              <li className="text-danger">
                {t('rules.csv.unknownRows', {
                  count: pendingCsv.stats.unknownRows.length,
                  sample: `${pendingCsv.stats.unknownRows.slice(0, 5).join(', ')}${pendingCsv.stats.unknownRows.length > 5 ? '…' : ''}`,
                })}
              </li>
            )}
          </ul>
        )}
      </Dialog>
    </div>
  )
}
