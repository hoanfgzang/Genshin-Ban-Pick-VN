import * as Tabs from '@radix-ui/react-tabs'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { Chip } from '@/components/ui/Chip'
import { ElementIcon } from '@/components/ui/ElementIcon'
import { useAuthStore } from '@/features/auth/authStore'
import { CostSimulatorPanel } from '@/features/cost/CostSimulatorPanel'
import { createSimSlot, type SimSlot } from '@/features/cost/simSlot'
import { PlayerInventoryCostTable } from '@/features/cost/PlayerInventoryCostTable'
import { WEAPONS, type Rarity, type WeaponType } from '@/domain/character'
import { COST_CHARACTER_BY_SLUG, COST_CHARACTERS } from '@/domain/characters'
import { isTravelerElementSlug } from '@/domain/traveler'
import {
  calcCharacterCost,
  calcCostPenaltySeconds,
  calcWeaponCost,
  calcWeaponRefinementSeconds,
  formatCost,
  formatSeconds,
  getWeaponCustomCostMode,
  round2,
} from '@/domain/cost'
import {
  getEffective3v3Timers,
  getStepBaseSeconds,
  splitDraftIntoPhases,
  type RuleSet,
} from '@/domain/ruleset'
import { REFINEMENTS, type WeaponRarity } from '@/domain/weapon'
import { WEAPONS_LIST } from '@/domain/weapons'
import {
  getCharacterName,
  getElementLabel,
  getTieBreakOptions,
  getWeaponName,
  getWeaponTypeLabel,
  useT,
} from '@/i18n'
import { cn } from '@/lib/cn'
import { inventoryService, type SideOwnedChar } from '@/services'
import {
  COST_ELEMENT_ORDER,
  filterAndSortCharacters,
  filterAndSortWeapons,
  type CharCostSortKey,
  type ElementFilterValue,
  type WeaponCostSortKey,
} from './costTableUtils'

interface Props {
  ruleset: RuleSet
}

const CONSTELLATIONS = [0, 1, 2, 3, 4, 5, 6] as const

export function RuleSetViewer({ ruleset }: Props) {
  const { locale, t } = useT()
  const user = useAuthStore((s) => s.user)
  const { config } = ruleset
  const { costRules } = config
  const t3 = getEffective3v3Timers(config)
  const [sampleCost, setSampleCost] = useState('8')
  const [myOwnedChars, setMyOwnedChars] = useState<Record<string, SideOwnedChar>>({})
  const [simSlots, setSimSlots] = useState<SimSlot[]>([])
  const [lookupTab, setLookupTab] = useState<'characters' | 'weapons' | 'check_cost'>('characters')

  useEffect(() => {
    if (!user?.id) return
    let mounted = true
    void inventoryService
      .get(user.id)
      .then((inv) => {
        if (!mounted) return
        const mapped: Record<string, SideOwnedChar> = {}
        for (const [slug, entry] of Object.entries(inv.characters)) {
          mapped[slug] = { slug, constellation: entry.constellation, level: entry.level }
        }
        setMyOwnedChars(mapped)
      })
      .catch(() => {
        // Ignore if user inventory fails to load on rules view
      })
    return () => {
      mounted = false
    }
  }, [user?.id])
  const [charQuery, setCharQuery] = useState('')
  const [charElements, setCharElements] = useState<ElementFilterValue[]>([])
  const [charRarity, setCharRarity] = useState<Rarity | null>(null)
  const [onlyCharOverrides, setOnlyCharOverrides] = useState(false)
  const [onlyCharCustom, setOnlyCharCustom] = useState(false)
  const [charSort, setCharSort] = useState<CharCostSortKey>('default')

  const [weaponQuery, setWeaponQuery] = useState('')
  const [weaponTypeFilter, setWeaponTypeFilter] = useState<WeaponType | null>(null)
  const [weaponRarityFilter, setWeaponRarityFilter] = useState<WeaponRarity | null>(null)
  const [onlyWeaponOverrides, setOnlyWeaponOverrides] = useState(false)
  const [onlyWeaponCustom, setOnlyWeaponCustom] = useState(false)
  const [weaponSort, setWeaponSort] = useState<WeaponCostSortKey>('default')

  const blueBans = config.draftSteps.filter((s) => s.side === 'blue' && s.action === 'ban').length
  const bluePicks = config.draftSteps.filter((s) => s.side === 'blue' && s.action === 'pick').length
  const redBans = config.draftSteps.filter((s) => s.side === 'red' && s.action === 'ban').length
  const redPicks = config.draftSteps.filter((s) => s.side === 'red' && s.action === 'pick').length
  const draftPhases = useMemo(
    () => splitDraftIntoPhases(config.draftSteps),
    [config.draftSteps],
  )
  const tieBreakOptions = getTieBreakOptions(locale)
  const tieBreak =
    tieBreakOptions.find((o) => o.value === (config.tieBreakRule ?? 'none')) ??
    tieBreakOptions[0]

  const parsedSampleCost = Number.isFinite(Number(sampleCost)) ? Math.max(0, Number(sampleCost)) : 0
  const samplePenalty = calcCostPenaltySeconds(parsedSampleCost, costRules)

  const charCustomMap = useMemo(
    () => costRules.characterCustomCosts ?? {},
    [costRules.characterCustomCosts],
  )
  const weaponCustomMap = useMemo(
    () => costRules.weaponCustomCosts ?? {},
    [costRules.weaponCustomCosts],
  )

  const charCustomCount = useMemo(
    () => Object.values(charCustomMap).reduce((sum, list) => sum + list.length, 0),
    [charCustomMap],
  )
  const charOverriddenCount = useMemo(
    () =>
      COST_CHARACTERS.filter(
        (c) => c.slug in costRules.characterOverrides || (charCustomMap[c.slug]?.length ?? 0) > 0,
      ).length,
    [costRules.characterOverrides, charCustomMap],
  )

  const filteredCharacters = useMemo(
    () =>
      filterAndSortCharacters(
        COST_CHARACTERS,
        costRules,
        {
          query: charQuery,
          elements: charElements,
          rarity: charRarity,
          onlyOverridden: onlyCharOverrides,
          onlyCustom: onlyCharCustom,
          sort: charSort,
        },
        locale,
      ),
    [charQuery, charElements, charRarity, onlyCharOverrides, onlyCharCustom, charSort, costRules, locale],
  )

  const weaponCustomCount = useMemo(
    () => Object.values(weaponCustomMap).reduce((sum, list) => sum + list.length, 0),
    [weaponCustomMap],
  )

  const overriddenWeaponCount = useMemo(
    () =>
      WEAPONS_LIST.filter(
        (w) =>
          w.slug in costRules.weaponCostOverrides ||
          w.slug in costRules.weaponRefinementOverrides ||
          (weaponCustomMap[w.slug]?.length ?? 0) > 0,
      ).length,
    [costRules.weaponCostOverrides, costRules.weaponRefinementOverrides, weaponCustomMap],
  )

  const filteredWeapons = useMemo(
    () =>
      filterAndSortWeapons(
        WEAPONS_LIST,
        costRules,
        {
          query: weaponQuery,
          weaponType: weaponTypeFilter,
          rarity: weaponRarityFilter,
          onlyOverridden: onlyWeaponOverrides,
          onlyCustom: onlyWeaponCustom,
          sort: weaponSort,
        },
        locale,
      ),
    [
      weaponQuery,
      weaponTypeFilter,
      weaponRarityFilter,
      onlyWeaponOverrides,
      onlyWeaponCustom,
      weaponSort,
      costRules,
      locale,
    ],
  )

  const toggleCharElement = (el: ElementFilterValue) => {
    setCharElements((prev) => (prev.includes(el) ? prev.filter((x) => x !== el) : [...prev, el]))
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-gold-strong">{ruleset.name}</h2>
              {ruleset.isDefault && (
                <span className="rounded-full bg-gold/15 px-2.5 py-0.5 text-xs font-semibold text-gold-strong">
                  {t('rules.defaultBadge')}
                </span>
              )}
              {!ruleset.isActive && (
                <span className="rounded-full bg-danger/15 px-2.5 py-0.5 text-xs font-semibold text-danger">
                  {t('rules.hiddenBadge')}
                </span>
              )}
            </div>
            {ruleset.description && (
              <p className="mt-1.5 max-w-3xl text-sm text-muted">{ruleset.description}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3 lg:grid-cols-6">
            <StatBox label={t('rules.stat.blueLeft')} value={`${blueBans} Ban · ${bluePicks} Pick`} cls="text-hydro" />
            <StatBox label={t('rules.stat.redRight')} value={`${redBans} Ban · ${redPicks} Pick`} cls="text-danger" />
            <StatBox
              label={t('rules.stat.timers')}
              value={`${(config.banSeconds ?? config.perTurnSeconds) || '∞'}s / ${(config.pickSeconds ?? config.perTurnSeconds) || '∞'}s / ${config.weaponPhaseSeconds || '∞'}s`}
            />
            <StatBox
              label={t('rules.stat.reserveTime')}
              value={
                config.useReserveTime
                  ? t('rules.stat.reservePerPlayer', { seconds: config.reserveTimeSeconds ?? 120 })
                  : t('rules.stat.notUsed')
              }
              cls={config.useReserveTime ? 'text-gold-strong' : 'text-muted'}
            />
            <StatBox
              label={t('rules.stat.maxOvertime')}
              value={
                (config.maxOvertimeSeconds ?? 600) > 0
                  ? `${Math.floor((config.maxOvertimeSeconds ?? 600) / 60)}:${String((config.maxOvertimeSeconds ?? 600) % 60).padStart(2, '0')} (${config.maxOvertimeSeconds ?? 600}s)`
                  : t('rules.stat.unlimited')
              }
              cls={(config.maxOvertimeSeconds ?? 600) > 0 ? 'text-danger' : 'text-muted'}
            />
            <StatBox label={t('rules.stat.chamberBase')} value={t('rules.stat.chamberBaseVal')} cls="text-gold-strong" />
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-line/70 bg-bg/40 px-3.5 py-2.5 text-xs">
          <span className="text-muted">{t('rules.tieBreakLabel')} </span>
          <strong className="text-gold-strong">{tieBreak.label}</strong>
          <span className="text-muted"> — {tieBreak.description}</span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/35 bg-amber-500/8 px-3.5 py-2.5 text-xs">
          <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
            3v3 · BETA
          </span>
          <strong className="text-gold-strong">{t('rules.stat.team3v3Label')}</strong>
          <span className="font-mono text-text">
            Ban {t3.banSeconds > 0 ? `${Math.floor(t3.banSeconds / 60)}:${String(t3.banSeconds % 60).padStart(2, '0')}` : '∞'} ·{' '}
            Pick {t3.pickSeconds > 0 ? `${Math.floor(t3.pickSeconds / 60)}:${String(t3.pickSeconds % 60).padStart(2, '0')}` : '∞'} ·{' '}
            {t('rules.stat.reserveTime')}{' '}
            {t3.useReserveTime ? `${t3.reserveTimeSeconds}s` : t('rules.stat.notUsed')} ·{' '}
            {t('rules.stat.weaponShortLabel')}{' '}
            {t3.weaponPhaseSeconds > 0 ? `${Math.floor(t3.weaponPhaseSeconds / 60)}:${String(t3.weaponPhaseSeconds % 60).padStart(2, '0')}` : '∞'} ·{' '}
            {t('rules.stat.overtimeShortLabel')}{' '}
            {t3.maxOvertimeSeconds > 0 ? `${Math.floor(t3.maxOvertimeSeconds / 60)}:${String(t3.maxOvertimeSeconds % 60).padStart(2, '0')}` : '∞'}
          </span>
        </div>

        <div className="mt-5">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
            {t('rules.draftOrderTitle', {
              steps: config.draftSteps.length,
              phases: draftPhases.length,
            })}
          </h3>
          <div className="flex flex-col gap-2">
            {draftPhases.map((phase) => (
              <div
                key={phase.phaseNumber}
                className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line/60 bg-bg/35 px-2.5 py-2"
              >
                <span className="mr-1 rounded bg-gold/15 px-2 py-0.5 text-[11px] font-bold text-gold-strong">
                  Phase {phase.phaseNumber} ({phase.blueBans} Ban · {phase.bluePicks}-{phase.redPicks} Pick)
                </span>
                {phase.steps.map((s) => {
                  const stepSec = getStepBaseSeconds(config, s)
                  return (
                    <span
                      key={s.step}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold',
                        s.side === 'blue'
                          ? 'border-hydro/40 bg-hydro/10 text-hydro'
                          : 'border-danger/40 bg-danger/10 text-danger',
                      )}
                    >
                      <span className="opacity-70">#{s.step}</span>
                      <span>
                        {s.side === 'blue' ? t('rules.sideShort.blue') : t('rules.sideShort.red')}
                      </span>
                      <span className="rounded bg-black/30 px-1 text-[10px] uppercase">{s.action}</span>
                      <span className="font-mono text-[10px] opacity-80">{stepSec > 0 ? `${stepSec}s` : '∞'}</span>
                    </span>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="panel grid gap-5 p-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h3 className="mb-2 text-base font-bold text-text">{t('rules.conversionTitle')}</h3>
          <p className="mb-3 text-xs text-muted">
            {t('rules.conversionFormulaPrefix')}{' '}
            <strong className="text-text">{t('rules.conversionFormulaCost')}</strong> +{' '}
            <strong className="text-text">{t('rules.conversionFormulaRef')}</strong> +{' '}
            <strong className="text-text">{t('rules.conversionFormulaOvertime')}</strong> +{' '}
            <strong className="text-text">{t('rules.conversionFormulaChambers')}</strong>{' '}
            {t('rules.conversionFormulaSuffix')}
          </p>
          {costRules.milestones.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-left text-sm">
                <thead className="bg-panel-2 text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2">{t('rules.milestoneCol.range')}</th>
                    <th className="px-3 py-2">{t('rules.milestoneCol.multiplier')}</th>
                    <th className="px-3 py-2">{t('rules.milestoneCol.bonus')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {costRules.milestones.map((m, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-medium">
                        {formatCost(m.minCost)} → {m.maxCost === null ? '∞' : formatCost(m.maxCost)}
                      </td>
                      <td className="px-3 py-2 text-gold-strong">
                        {t('rules.milestoneMultiplierVal', { sec: formatSeconds(m.secondsPerCost) })}
                      </td>
                      <td className="px-3 py-2 text-muted">
                        {m.bonusSeconds > 0 ? `+${formatSeconds(m.bonusSeconds)}` : '0s'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-lg border border-line bg-bg/40 p-3 text-sm">
              {t('rules.flatRatePrefix')}{' '}
              <strong className="text-gold-strong">+{formatSeconds(costRules.baseSecondsPerCost)}</strong>{' '}
              {t('rules.flatRateSuffix')}
            </div>
          )}
          <div className="mt-3 grid gap-2 rounded-lg border border-line/80 bg-bg/40 p-3 text-xs sm:grid-cols-2">
            <div>
              <span className="text-muted">{t('rules.defaultWeaponCostLabel')} </span>
              <strong className="text-text">5★ = {formatCost(costRules.defaultWeapon5Cost)}</strong>
              <span className="text-muted"> · </span>
              <strong className="text-text">4★ = {formatCost(costRules.defaultWeapon4Cost)}</strong>
            </div>
            <div>
              <span className="text-muted">{t('rules.defaultWeaponRefLabel')} </span>
              <strong className="text-pyro">
                5★ ({costRules.defaultWeapon5RefinementSeconds.map((s) => `+${formatSeconds(s)}`).join(' / ')})
              </strong>
              <span className="text-muted"> · </span>
              <strong className="text-text">
                4★ ({costRules.defaultWeapon4RefinementSeconds.map((s) => `+${formatSeconds(s)}`).join(' / ')})
              </strong>
            </div>
          </div>
          {costRules.draftBonusSecondsPerCost > 0 && (
            <p className="mt-2 text-xs text-hydro">
              {t('rules.draftBonusHint', { sec: formatSeconds(costRules.draftBonusSecondsPerCost) })}
            </p>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-gold/25 bg-bg/50 p-4">
          <div>
            <h4 className="text-sm font-bold text-gold-strong">{t('rules.calcTitle')}</h4>
            <p className="mt-1 text-xs text-muted">{t('rules.calcDesc')}</p>
            <input
              type="number"
              min={0}
              step="0.5"
              value={sampleCost}
              onChange={(e) => setSampleCost(e.target.value)}
              className="mt-2 h-10 w-full rounded-lg border border-line bg-panel px-3 text-sm text-text focus:border-gold focus:outline-none"
            />
          </div>
          <div className="mt-4 rounded-lg bg-panel-2 p-3 text-center">
            <div className="text-xs text-muted">{t('rules.calcResultLabel')}</div>
            <div className="text-2xl font-extrabold text-gold-strong">+{formatSeconds(samplePenalty)}</div>
          </div>
        </div>
      </section>

      <section className="panel p-5">
        <Tabs.Root
          value={lookupTab}
          onValueChange={(v) => setLookupTab(v as 'characters' | 'weapons' | 'check_cost')}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold">{t('rules.lookupTitle')}</h3>
            <Tabs.List className="inline-flex flex-wrap rounded-lg border border-line bg-bg/60 p-1">
              <Tabs.Trigger
                value="characters"
                className="cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold text-muted transition data-[state=active]:bg-gold data-[state=active]:text-bg"
              >
                {t('rules.tab.characters', { count: COST_CHARACTERS.length })}
              </Tabs.Trigger>
              <Tabs.Trigger
                value="weapons"
                className="cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold text-muted transition data-[state=active]:bg-gold data-[state=active]:text-bg"
              >
                {t('rules.tab.weapons', { count: WEAPONS_LIST.length })}
              </Tabs.Trigger>
              <Tabs.Trigger
                value="check_cost"
                className="cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold text-muted transition data-[state=active]:bg-gold data-[state=active]:text-bg"
              >
                {t('cost.tabRulesCheckCost')}
              </Tabs.Trigger>
            </Tabs.List>
          </div>

          <Tabs.Content value="characters" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={charQuery}
                onChange={(e) => setCharQuery(e.target.value)}
                placeholder={t('rules.searchChar')}
                className="h-9 w-full max-w-xs rounded-lg border border-line bg-bg/60 px-3 text-sm text-text focus:border-gold focus:outline-none"
              />
              <label className="flex items-center gap-1.5 text-xs text-muted">
                <span>{t('rules.sortLabel')}</span>
                <select
                  value={charSort}
                  onChange={(e) => setCharSort(e.target.value as CharCostSortKey)}
                  className="h-9 cursor-pointer rounded-lg border border-line bg-bg/60 px-2.5 text-xs text-text focus:border-gold focus:outline-none"
                >
                  <option value="default">{t('rules.sort.default')}</option>
                  <option value="name_asc">{t('rules.sort.nameAsc')}</option>
                  <option value="name_desc">{t('rules.sort.nameDesc')}</option>
                  <option value="element">{t('rules.sort.element')}</option>
                </select>
              </label>
              <Chip active={charRarity === 5} onClick={() => setCharRarity((r) => (r === 5 ? null : 5))}>
                5★
              </Chip>
              <Chip active={charRarity === 4} onClick={() => setCharRarity((r) => (r === 4 ? null : 4))}>
                4★
              </Chip>
              <Chip active={onlyCharOverrides} onClick={() => setOnlyCharOverrides((v) => !v)}>
                {t('rules.filter.overridden', { count: charOverriddenCount })}
              </Chip>
              <Chip active={onlyCharCustom} onClick={() => setOnlyCharCustom((v) => !v)}>
                {t('rules.filter.specialCond', { count: charCustomCount })}
              </Chip>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('rules.filter.elementAria')}>
              <span className="mr-1 text-xs text-muted">{t('rules.filter.elementLabel')}</span>
              {COST_ELEMENT_ORDER.map((el) => (
                <Chip key={el} active={charElements.includes(el)} onClick={() => toggleCharElement(el)}>
                  <ElementIcon element={el} className="size-3.5" />
                  {getElementLabel(el, locale)}
                </Chip>
              ))}
              <Chip active={charElements.includes('none')} onClick={() => toggleCharElement('none')}>
                {t('common.other')}
              </Chip>
              {(charQuery || charElements.length > 0 || charRarity || onlyCharOverrides || onlyCharCustom) && (
                <button
                  type="button"
                  onClick={() => {
                    setCharQuery('')
                    setCharElements([])
                    setCharRarity(null)
                    setOnlyCharOverrides(false)
                    setOnlyCharCustom(false)
                  }}
                  className="ml-1 cursor-pointer text-xs font-medium text-gold underline-offset-2 hover:underline"
                >
                  {t('rules.filter.clear')}
                </button>
              )}
            </div>

            <div className="max-h-[28rem] overflow-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="sticky top-0 bg-panel-2 text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2">{t('rules.table.character', { count: filteredCharacters.length })}</th>
                    {CONSTELLATIONS.map((c) => (
                      <th key={c} className="px-2 py-2 text-center">
                        C{c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {filteredCharacters.map((c) => {
                    const isOverridden = c.slug in costRules.characterOverrides
                    const customList = charCustomMap[c.slug] ?? []
                    return (
                      <Fragment key={c.slug}>
                        <tr className={isOverridden || customList.length > 0 ? 'bg-gold/5' : undefined}>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <img src={c.icon} alt="" className="size-7 rounded-md object-cover" loading="lazy" />
                              {c.element && <ElementIcon element={c.element} className="size-3.5 shrink-0" />}
                              <span className="font-medium text-text">{getCharacterName(c, locale)}</span>
                              <span className="text-[11px] text-muted">{c.rarity}★</span>
                              {isTravelerElementSlug(c.slug) && (
                                <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-semibold text-gold-strong">
                                  {t('rules.badge.maleFemale')}
                                </span>
                              )}
                              {isOverridden && (
                                <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-semibold text-gold-strong">
                                  {t('rules.badge.custom')}
                                </span>
                              )}
                              {customList.length > 0 && (
                                <span className="rounded bg-hydro/20 px-1.5 py-0.5 text-[10px] font-semibold text-hydro">
                                  {t('rules.badge.condCount', { count: customList.length })}
                                </span>
                              )}
                            </div>
                          </td>
                          {CONSTELLATIONS.map((lvl) => {
                            const val = calcCharacterCost(c.slug, lvl, costRules)
                            return (
                              <td
                                key={lvl}
                                className={cn(
                                  'px-2 py-2 text-center font-mono',
                                  val > 0 ? 'font-semibold text-gold-strong' : 'text-muted/60',
                                )}
                              >
                                {formatCost(val)}
                              </td>
                            )
                          })}
                        </tr>
                        {customList.map((cc) => (
                          <tr key={`${c.slug}-${cc.id}`} className="bg-hydro/5 text-xs">
                            <td className="py-1.5 pr-3 pl-9">
                              <span className="mr-1.5 rounded bg-hydro/20 px-1.5 py-0.5 text-[10px] font-bold text-hydro">
                                {t('rules.badge.condition')}
                              </span>
                              <span className="text-text">{cc.note}</span>
                            </td>
                            {CONSTELLATIONS.map((lvl) => {
                              const val = cc.costs[lvl] ?? 0
                              return (
                                <td
                                  key={lvl}
                                  className={cn(
                                    'px-2 py-1.5 text-center font-mono',
                                    val > 0 ? 'font-semibold text-hydro' : 'text-muted/60',
                                  )}
                                >
                                  {formatCost(val)}
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Tabs.Content>

          <Tabs.Content value="weapons" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={weaponQuery}
                onChange={(e) => setWeaponQuery(e.target.value)}
                placeholder={t('rules.searchWeapon')}
                className="h-9 w-full max-w-xs rounded-lg border border-line bg-bg/60 px-3 text-sm text-text focus:border-gold focus:outline-none"
              />
              <label className="flex items-center gap-1.5 text-xs text-muted">
                <span>{t('rules.sortLabel')}</span>
                <select
                  value={weaponSort}
                  onChange={(e) => setWeaponSort(e.target.value as WeaponCostSortKey)}
                  className="h-9 cursor-pointer rounded-lg border border-line bg-bg/60 px-2.5 text-xs text-text focus:border-gold focus:outline-none"
                >
                  <option value="default">{t('rules.sort.default')}</option>
                  <option value="name_asc">{t('rules.sort.nameAsc')}</option>
                  <option value="name_desc">{t('rules.sort.nameDesc')}</option>
                  <option value="rarity">{t('rules.sort.rarity')}</option>
                  <option value="weaponType">{t('rules.sort.weaponType')}</option>
                </select>
              </label>
              {([5, 4] as const).map((r) => (
                <Chip
                  key={r}
                  active={weaponRarityFilter === r}
                  onClick={() => setWeaponRarityFilter((cur) => (cur === r ? null : r))}
                >
                  {r}★
                </Chip>
              ))}
              {WEAPONS.map((wt) => (
                <Chip
                  key={wt}
                  active={weaponTypeFilter === wt}
                  onClick={() => setWeaponTypeFilter((cur) => (cur === wt ? null : wt))}
                >
                  {getWeaponTypeLabel(wt, locale)}
                </Chip>
              ))}
              <Chip active={onlyWeaponOverrides} onClick={() => setOnlyWeaponOverrides((v) => !v)}>
                {t('rules.filter.overridden', { count: overriddenWeaponCount })}
              </Chip>
              <Chip active={onlyWeaponCustom} onClick={() => setOnlyWeaponCustom((v) => !v)}>
                {t('rules.filter.specialCond', { count: weaponCustomCount })}
              </Chip>
            </div>

            <div className="max-h-[28rem] overflow-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="sticky top-0 bg-panel-2 text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2">{t('rules.table.weapon', { count: filteredWeapons.length })}</th>
                    <th className="px-2 py-2 text-center">{t('rules.table.cost')}</th>
                    {REFINEMENTS.map((r) => (
                      <th key={r} className="px-2 py-2 text-center">
                        R{r} (s)
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {filteredWeapons.map((w) => {
                    const isBaseOverridden =
                      w.slug in costRules.weaponCostOverrides ||
                      w.slug in costRules.weaponRefinementOverrides
                    const customList = weaponCustomMap[w.slug] ?? []
                    const baseCost = calcWeaponCost(w.slug, costRules)
                    return (
                      <Fragment key={w.slug}>
                        <tr className={isBaseOverridden || customList.length > 0 ? 'bg-gold/5' : undefined}>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <img src={w.icon} alt="" className="size-7 rounded-md bg-bg/60 object-contain" loading="lazy" />
                              <span className="font-medium text-text">{getWeaponName(w, locale)}</span>
                              <span className="text-[11px] text-muted">
                                {w.rarity}★ · {getWeaponTypeLabel(w.weaponType, locale)}
                              </span>
                              {isBaseOverridden && (
                                <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-semibold text-gold-strong">
                                  {t('rules.badge.custom')}
                                </span>
                              )}
                              {customList.length > 0 && (
                                <span className="rounded bg-hydro/20 px-1.5 py-0.5 text-[10px] font-semibold text-hydro">
                                  {t('rules.badge.condCount', { count: customList.length })}
                                </span>
                              )}
                            </div>
                          </td>
                          <td
                            className={cn(
                              'px-2 py-2 text-center font-mono',
                              baseCost > 0 ? 'font-semibold text-gold-strong' : 'text-muted/60',
                            )}
                          >
                            {formatCost(baseCost)}
                          </td>
                          {REFINEMENTS.map((r) => {
                            const val = calcWeaponRefinementSeconds(w.slug, r, costRules)
                            return (
                              <td
                                key={r}
                                className={cn(
                                  'px-2 py-2 text-center font-mono',
                                  val > 0 ? 'font-semibold text-pyro' : 'text-muted/60',
                                )}
                              >
                                {val > 0 ? `+${formatSeconds(val)}` : '0s'}
                              </td>
                            )
                          })}
                        </tr>
                        {customList.map((wc) => {
                          const isSig = getWeaponCustomCostMode(wc) === 'signature'
                          const sigChar =
                            isSig && wc.characterSlug
                              ? COST_CHARACTER_BY_SLUG.get(wc.characterSlug)
                              : undefined
                          const sigCosts =
                            isSig && wc.constellationCosts && wc.constellationCosts.length === 7
                              ? wc.constellationCosts
                              : null
                          const sigMin = sigCosts ? Math.min(...sigCosts) : wc.cost
                          const sigMax = sigCosts ? Math.max(...sigCosts) : wc.cost
                          const sigRangeLabel =
                            round2(sigMin) === round2(sigMax)
                              ? formatCost(sigMin)
                              : `${formatCost(sigMin)}–${formatCost(sigMax)}`

                          return (
                            <tr
                              key={`${w.slug}-${wc.id}`}
                              className={cn('text-xs', isSig ? 'bg-gold/8' : 'bg-hydro/5')}
                            >
                              <td className="py-1.5 pr-3 pl-9">
                                {isSig ? (
                                  <div className="flex flex-col gap-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="rounded bg-gold/25 px-1.5 py-0.5 text-[10px] font-bold text-gold-strong">
                                        {t('rules.badge.signaturePrefix')} ·{' '}
                                        {sigChar ? getCharacterName(sigChar, locale) : wc.characterSlug}
                                      </span>
                                      <span className="text-text">{wc.note}</span>
                                    </div>
                                    {sigCosts && (
                                      <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                                        {CONSTELLATIONS.map((cLvl) => {
                                          const val = sigCosts[cLvl] ?? 0
                                          const changed = round2(val) !== round2(baseCost)
                                          return (
                                            <span
                                              key={cLvl}
                                              className={cn(
                                                'rounded border px-1.5 py-0.5',
                                                changed
                                                  ? 'border-gold/50 bg-gold/15 font-bold text-gold-strong'
                                                  : 'border-line/70 bg-bg/50 text-muted',
                                              )}
                                            >
                                              C{cLvl}: {formatCost(val)}
                                            </span>
                                          )
                                        })}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <>
                                    <span className="mr-1.5 rounded bg-hydro/20 px-1.5 py-0.5 text-[10px] font-bold text-hydro">
                                      {t('rules.badge.condition')}
                                    </span>
                                    <span className="text-text">{wc.note}</span>
                                  </>
                                )}
                              </td>
                              <td
                                className={cn(
                                  'px-2 py-1.5 text-center font-mono',
                                  isSig
                                    ? sigMax > 0
                                      ? 'font-semibold text-gold-strong'
                                      : 'text-muted/60'
                                    : wc.cost > 0
                                      ? 'font-semibold text-hydro'
                                      : 'text-muted/60',
                                )}
                              >
                                {isSig ? sigRangeLabel : formatCost(wc.cost)}
                              </td>
                              {REFINEMENTS.map((r, rIdx) => {
                                const val = wc.refinementSeconds[rIdx] ?? 0
                                return (
                                  <td
                                    key={r}
                                    className={cn(
                                      'px-2 py-1.5 text-center font-mono',
                                      val > 0 ? 'font-semibold text-pyro' : 'text-muted/60',
                                    )}
                                  >
                                    {val > 0 ? `+${formatSeconds(val)}` : '0s'}
                                  </td>
                                )
                              })}
                            </tr>
                          )
                        })}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Tabs.Content>

          <Tabs.Content value="check_cost" className="flex flex-col gap-5">
            <div>
              <h4 className="mb-2 text-sm font-bold text-gold-strong">
                {t('cost.sim.sectionTitle')}
              </h4>
              <CostSimulatorPanel
                costRules={costRules}
                defaultMode="1v1"
                players={
                  user && Object.keys(myOwnedChars).length > 0
                    ? [
                        {
                          id: 'me',
                          label: user.isGuest ? t('userMenu.guest') : user.displayName,
                          ownedCharacters: myOwnedChars,
                        },
                      ]
                    : []
                }
                slots={simSlots}
                onChangeSlots={setSimSlots}
              />
            </div>

            {user && Object.keys(myOwnedChars).length > 0 && (
              <div className="border-t border-line pt-4">
                <h4 className="mb-2 text-sm font-bold text-gold-strong">
                  {t('cost.table.myInventoryTitle')}
                </h4>
                <PlayerInventoryCostTable
                  costRules={costRules}
                  ownedCharacters={myOwnedChars}
                  onAddToSimulator={(characterSlug, constellation) =>
                    setSimSlots((prev) => [
                      ...prev,
                      createSimSlot({
                        characterSlug,
                        constellation,
                        charCustomCostId: null,
                        weaponSlug: null,
                        refinement: 1,
                        weaponCustomCostId: null,
                      }),
                    ])
                  }
                />
              </div>
            )}
          </Tabs.Content>
        </Tabs.Root>
      </section>
    </div>
  )
}

function StatBox({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return (
    <div className="rounded-lg border border-line/70 bg-bg/50 px-3 py-2">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={cn('text-sm font-bold', cls ?? 'text-text')}>{value}</div>
    </div>
  )
}
