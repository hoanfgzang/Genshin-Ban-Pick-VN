import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ElementIcon } from '@/components/ui/ElementIcon'
import { COST_CHARACTER_BY_SLUG, COST_CHARACTERS } from '@/domain/characters'
import {
  calcCharacterCost,
  calcCostPenaltySeconds,
  calcWeaponCost,
  calcWeaponRefinementSeconds,
  findSignatureWeaponCustomCost,
  formatCost,
  formatSeconds,
  getCharacterCustomCosts,
  getOtherWeaponCustomCosts,
  round2,
} from '@/domain/cost'
import type { CostRules } from '@/domain/ruleset'
import { getOwnedTraveler, isTravelerElementSlug } from '@/domain/traveler'
import { WEAPONS_LIST } from '@/domain/weapons'
import { getCharacterName, getWeaponName, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import type { SideOwnedChar } from '@/services'
import { createSimSlot, type SimSlot } from './simSlot'

export interface SimPlayerSource {
  id: string
  label: string
  ownedCharacters: Record<string, SideOwnedChar>
}

export interface SimPreset {
  id: string
  label: string
  slots: Omit<SimSlot, 'id'>[]
}

interface Props {
  costRules: CostRules
  defaultMode?: '1v1' | '3v3'
  lockMode?: boolean
  players?: SimPlayerSource[]
  quickLoadPresets?: SimPreset[]
  slots: SimSlot[]
  onChangeSlots: (next: SimSlot[]) => void
}

export function CostSimulatorPanel({
  costRules,
  defaultMode = '1v1',
  lockMode = false,
  players = [],
  quickLoadPresets = [],
  slots,
  onChangeSlots,
}: Props) {
  const { t, locale } = useT()
  const [simMode, setSimMode] = useState<'1v1' | '3v3'>(defaultMode)
  const [selectedSourceId, setSelectedSourceId] = useState<string>(players[0]?.id ?? 'manual')
  const [addCharSlug, setAddCharSlug] = useState<string>('')

  const effectiveMode = lockMode ? defaultMode : simMode
  const activeCostRules = useMemo<CostRules>(() => {
    if (effectiveMode === '3v3') {
      return {
        ...costRules,
        milestones: [],
        baseSecondsPerCost: costRules.milestones.length > 0 ? 5 : costRules.baseSecondsPerCost,
      }
    }
    return costRules
  }, [costRules, effectiveMode])

  const selectedPlayer = useMemo(
    () => players.find((p) => p.id === selectedSourceId) ?? null,
    [players, selectedSourceId],
  )

  const resolveConstellationForSource = (slug: string): number => {
    if (!selectedPlayer) return 0
    if (isTravelerElementSlug(slug)) {
      return getOwnedTraveler(selectedPlayer.ownedCharacters)?.entry.constellation ?? 0
    }
    return selectedPlayer.ownedCharacters[slug]?.constellation ?? 0
  }

  const handleAddChar = () => {
    if (!addCharSlug) return
    const c = resolveConstellationForSource(addCharSlug)
    onChangeSlots([
      ...slots,
      createSimSlot({
        characterSlug: addCharSlug,
        constellation: c,
        charCustomCostId: null,
        weaponSlug: null,
        refinement: 1,
        weaponCustomCostId: null,
      }),
    ])
    setAddCharSlug('')
  }

  const updateSlot = (id: string, patch: Partial<Omit<SimSlot, 'id'>>) => {
    onChangeSlots(slots.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }

  const removeSlot = (id: string) => {
    onChangeSlots(slots.filter((s) => s.id !== id))
  }

  const computed = useMemo(() => {
    const details = slots.map((slot) => {
      const charInfo = COST_CHARACTER_BY_SLUG.get(slot.characterSlug)
      const sigRule = slot.weaponSlug
        ? findSignatureWeaponCustomCost(slot.weaponSlug, slot.characterSlug, activeCostRules)
        : undefined
      const effectiveWeaponCustomId = sigRule ? sigRule.id : slot.weaponCustomCostId
      const cCost = calcCharacterCost(
        slot.characterSlug,
        slot.constellation,
        activeCostRules,
        slot.charCustomCostId,
      )
      const wCost = calcWeaponCost(
        slot.weaponSlug,
        activeCostRules,
        effectiveWeaponCustomId,
        slot.constellation,
      )
      const rSec = calcWeaponRefinementSeconds(
        slot.weaponSlug,
        slot.refinement,
        activeCostRules,
        effectiveWeaponCustomId,
      )
      return {
        slot,
        charInfo,
        sigRule,
        effectiveWeaponCustomId,
        cCost,
        wCost,
        rSec,
        rowCost: round2(cCost + wCost),
      }
    })

    const charTotal = round2(details.reduce((sum, d) => sum + d.cCost, 0))
    const weaponTotal = round2(details.reduce((sum, d) => sum + d.wCost, 0))
    const refSecTotal = round2(details.reduce((sum, d) => sum + d.rSec, 0))
    const totalCost = round2(charTotal + weaponTotal)
    const costPenaltySeconds = calcCostPenaltySeconds(totalCost, activeCostRules)
    const totalAddedSeconds = round2(costPenaltySeconds + refSecTotal)

    return {
      details,
      charTotal,
      weaponTotal,
      totalCost,
      costPenaltySeconds,
      refSecTotal,
      totalAddedSeconds,
    }
  }, [slots, activeCostRules])

  return (
    <div className="flex flex-col gap-4">
      {/* Controls bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-bg/45 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!lockMode && (
            <div className="inline-flex rounded-lg border border-line bg-panel p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setSimMode('1v1')}
                className={cn(
                  'cursor-pointer rounded-md px-3 py-1 font-semibold transition',
                  effectiveMode === '1v1' ? 'bg-gold text-bg' : 'text-muted hover:text-text',
                )}
              >
                {t('cost.sim.mode1v1')}
              </button>
              <button
                type="button"
                onClick={() => setSimMode('3v3')}
                className={cn(
                  'cursor-pointer rounded-md px-3 py-1 font-semibold transition',
                  effectiveMode === '3v3' ? 'bg-amber-400 text-bg' : 'text-muted hover:text-text',
                )}
              >
                {t('cost.sim.mode3v3')}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {quickLoadPresets.map((preset) => (
              <Button
                key={preset.id}
                size="sm"
                variant="secondary"
                onClick={() => onChangeSlots(preset.slots.map((s) => createSimSlot(s)))}
              >
                {preset.label}
              </Button>
            ))}
            {slots.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => onChangeSlots([])}>
                {t('cost.sim.clearAll')}
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {players.length > 0 && (
            <label className="flex items-center gap-1.5 text-xs text-muted">
              <span>{t('cost.sim.sourceLabel')}</span>
              <select
                value={selectedSourceId}
                onChange={(e) => setSelectedSourceId(e.target.value)}
                className="h-9 rounded-lg border border-line bg-panel px-2.5 text-xs text-text focus:border-gold focus:outline-none"
              >
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                <option value="manual">{t('cost.sim.sourceManual')}</option>
              </select>
            </label>
          )}

          <select
            value={addCharSlug}
            onChange={(e) => setAddCharSlug(e.target.value)}
            aria-label={t('cost.sim.selectCharPlaceholder')}
            className="h-9 min-w-48 flex-1 rounded-lg border border-line bg-panel px-2.5 text-xs text-text focus:border-gold focus:outline-none"
          >
            <option value="">{t('cost.sim.selectCharPlaceholder')}</option>
            {COST_CHARACTERS.map((c) => (
              <option key={c.slug} value={c.slug}>
                {getCharacterName(c, locale)} ({c.rarity}★)
              </option>
            ))}
          </select>
          <Button size="sm" variant="primary" disabled={!addCharSlug} onClick={handleAddChar}>
            {t('cost.sim.addBtn')}
          </Button>
        </div>
      </div>

      {/* Live Summary */}
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-gold/40 bg-gold/5 p-3 sm:grid-cols-5">
        <div className="rounded-lg bg-bg/50 px-2.5 py-2 text-center">
          <div className="text-[11px] text-muted">{t('cost.sim.charCost')}</div>
          <div className="font-mono text-base font-extrabold text-text">{formatCost(computed.charTotal)}</div>
        </div>
        <div className="rounded-lg bg-bg/50 px-2.5 py-2 text-center">
          <div className="text-[11px] text-muted">{t('cost.sim.weaponCost')}</div>
          <div className="font-mono text-base font-extrabold text-text">{formatCost(computed.weaponTotal)}</div>
        </div>
        <div className="rounded-lg bg-bg/50 px-2.5 py-2 text-center">
          <div className="text-[11px] text-muted">{t('cost.sim.totalCost')}</div>
          <div className="font-mono text-lg font-black text-gold-strong">{formatCost(computed.totalCost)}</div>
        </div>
        <div className="rounded-lg bg-bg/50 px-2.5 py-2 text-center">
          <div className="text-[11px] text-muted">{t('cost.sim.costPenalty')}</div>
          <div className="font-mono text-base font-extrabold text-gold-strong">
            +{formatSeconds(computed.costPenaltySeconds)}
            {computed.refSecTotal > 0 && (
              <span className="ml-1 text-[11px] font-semibold text-pyro">
                (+{formatSeconds(computed.refSecTotal)} TL)
              </span>
            )}
          </div>
        </div>
        <div className="col-span-2 rounded-lg bg-panel-2 px-2.5 py-2 text-center sm:col-span-1">
          <div className="text-[11px] text-muted">{t('cost.sim.totalAdded')}</div>
          <div className="font-mono text-lg font-black text-hydro">
            +{formatSeconds(computed.totalAddedSeconds)}
          </div>
        </div>
      </div>

      {/* Slots list */}
      {computed.details.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-muted">
          {t('cost.sim.empty')}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {computed.details.map(({ slot, charInfo, sigRule, cCost, wCost, rSec, rowCost }) => {
            const charCustomList = getCharacterCustomCosts(slot.characterSlug, activeCostRules)
            const matchingWeapons = charInfo
              ? WEAPONS_LIST.filter((w) => w.weaponType === charInfo.weapon)
              : []
            const otherWeaponCustoms = slot.weaponSlug
              ? getOtherWeaponCustomCosts(slot.weaponSlug, activeCostRules)
              : []

            return (
              <div
                key={slot.id}
                className="flex flex-col gap-2 rounded-xl border border-line bg-bg/50 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {charInfo && (
                      <img
                        src={charInfo.icon}
                        alt=""
                        className="size-9 shrink-0 rounded-lg object-cover"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-text">
                          {charInfo ? getCharacterName(charInfo, locale) : slot.characterSlug}
                        </span>
                        {charInfo?.element && (
                          <ElementIcon element={charInfo.element} className="size-3.5 shrink-0" />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted">
                        <span>
                          NV: <strong className="text-text">{formatCost(cCost)}</strong>
                        </span>
                        <span>
                          VK: <strong className="text-text">{formatCost(wCost)}</strong>
                        </span>
                        {rSec > 0 && <span className="text-pyro">TL +{formatSeconds(rSec)}</span>}
                        <span className="text-gold-strong font-bold">
                          = {formatCost(rowCost)} cost
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeSlot(slot.id)}
                    aria-label={t('common.delete')}
                    className="cursor-pointer rounded-md border border-line px-2 py-1 text-xs text-muted hover:border-danger hover:text-danger"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="flex flex-col gap-1 text-[11px] text-muted">
                    <span>{t('cost.table.colConst')}</span>
                    <select
                      value={slot.constellation}
                      onChange={(e) =>
                        updateSlot(slot.id, { constellation: Number(e.target.value) })
                      }
                      className="h-8 rounded-lg border border-line bg-panel px-2 text-xs text-text"
                    >
                      {[0, 1, 2, 3, 4, 5, 6].map((c) => (
                        <option key={c} value={c}>
                          C{c}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] text-muted">
                    <span>{t('cost.sim.weaponLabel')}</span>
                    <select
                      value={slot.weaponSlug ?? ''}
                      onChange={(e) =>
                        updateSlot(slot.id, {
                          weaponSlug: e.target.value || null,
                          weaponCustomCostId: null,
                        })
                      }
                      className="h-8 rounded-lg border border-line bg-panel px-2 text-xs text-text"
                    >
                      <option value="">{t('match.slot.default4Short')}</option>
                      {matchingWeapons.map((w) => (
                        <option key={w.slug} value={w.slug}>
                          {getWeaponName(w, locale)} ({w.rarity}★)
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] text-muted">
                    <span>{t('match.weaponModal.refinementLabel')}</span>
                    <select
                      disabled={!slot.weaponSlug}
                      value={slot.refinement}
                      onChange={(e) => updateSlot(slot.id, { refinement: Number(e.target.value) })}
                      className="h-8 rounded-lg border border-line bg-panel px-2 text-xs text-text disabled:opacity-45"
                    >
                      {[1, 2, 3, 4, 5].map((r) => (
                        <option key={r} value={r}>
                          R{r}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="flex flex-col justify-end gap-1 text-[11px]">
                    {sigRule ? (
                      <div className="flex h-8 items-center rounded-lg border border-gold/50 bg-gold/15 px-2 font-semibold text-gold-strong truncate">
                        {t('match.weaponModal.signatureBadge', { c: slot.constellation })}: {formatCost(wCost)}
                      </div>
                    ) : otherWeaponCustoms.length > 0 ? (
                      <select
                        value={slot.weaponCustomCostId ?? ''}
                        onChange={(e) =>
                          updateSlot(slot.id, { weaponCustomCostId: e.target.value || null })
                        }
                        className="h-8 rounded-lg border border-hydro/40 bg-panel px-2 text-xs text-text"
                      >
                        <option value="">{t('cost.sim.defaultWeaponRule')}</option>
                        {otherWeaponCustoms.map((wc) => (
                          <option key={wc.id} value={wc.id}>
                            {wc.note} ({formatCost(wc.cost)})
                          </option>
                        ))}
                      </select>
                    ) : charCustomList.length > 0 ? (
                      <select
                        value={slot.charCustomCostId ?? ''}
                        onChange={(e) =>
                          updateSlot(slot.id, { charCustomCostId: e.target.value || null })
                        }
                        className="h-8 rounded-lg border border-hydro/40 bg-panel px-2 text-xs text-text"
                      >
                        <option value="">{t('cost.sim.defaultCharRule')}</option>
                        {charCustomList.map((cc) => (
                          <option key={cc.id} value={cc.id}>
                            {cc.note} ({formatCost(cc.costs[slot.constellation] ?? 0)})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="flex h-8 items-center text-muted/60">—</span>
                    )}
                  </div>
                </div>

                {charCustomList.length > 0 && (sigRule || otherWeaponCustoms.length > 0) && (
                  <label className="flex items-center gap-2 text-[11px] text-muted">
                    <span>{t('cost.sim.charCustomLabel')}</span>
                    <select
                      value={slot.charCustomCostId ?? ''}
                      onChange={(e) =>
                        updateSlot(slot.id, { charCustomCostId: e.target.value || null })
                      }
                      className="h-7 rounded border border-hydro/40 bg-panel px-2 text-xs text-text"
                    >
                      <option value="">{t('cost.sim.defaultCharRule')}</option>
                      {charCustomList.map((cc) => (
                        <option key={cc.id} value={cc.id}>
                          {cc.note} ({formatCost(cc.costs[slot.constellation] ?? 0)})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
