import * as Tabs from '@radix-ui/react-tabs'
import { useEffect, useMemo, useState } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import { COST_CHARACTERS } from '@/domain/characters'
import {
  calcCharacterCost,
  calcWeaponCost,
  calcWeaponRefinementSeconds,
  formatCost,
  formatSeconds,
} from '@/domain/cost'
import type { CostRules, MatchSide, RuleSet } from '@/domain/ruleset'
import { WEAPONS_LIST } from '@/domain/weapons'
import { getCharacterName, getWeaponName, matchesCharacterQuery, matchesWeaponQuery, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { normalizeLineup } from '@/features/match/lineup'
import { rulesetService, type MatchState, type SideOwnedChar } from '@/services'
import {
  CostSimulatorPanel,
  type SimPlayerSource,
  type SimPreset,
} from './CostSimulatorPanel'
import { createSimSlot, type SimSlot } from './simSlot'
import { PlayerInventoryCostTable } from './PlayerInventoryCostTable'

interface MatchModeProps {
  mode: 'match'
  open: boolean
  onOpenChange: (open: boolean) => void
  state: MatchState
  mySide: MatchSide | null
  myMemberIndex?: number | null
}

interface ProfileModeProps {
  mode: 'profile'
  open: boolean
  onOpenChange: (open: boolean) => void
  playerName: string
  ownedCharacters: Record<string, SideOwnedChar>
  initialRulesets?: RuleSet[]
}

export type CostCheckerDialogProps = MatchModeProps | ProfileModeProps

export function CostCheckerDialog(props: CostCheckerDialogProps) {
  const { t, locale } = useT()
  const [activeTab, setActiveTab] = useState<'inventory' | 'simulator' | 'ruleset'>('inventory')
  const [simSlots, setSimSlots] = useState<SimSlot[]>([])
  const [selectedPlayerKey, setSelectedPlayerKey] = useState<string>('')
  const [rulesets, setRulesets] = useState<RuleSet[]>(
    props.mode === 'profile' && props.initialRulesets ? props.initialRulesets : [],
  )
  const [selectedRulesetId, setSelectedRulesetId] = useState<string>(
    props.mode === 'profile' && props.initialRulesets?.[0] ? props.initialRulesets[0].id : '',
  )
  const [rulesSearch, setRulesSearch] = useState('')
  const [rulesLookupKind, setRulesLookupKind] = useState<'chars' | 'weapons'>('chars')

  useEffect(() => {
    if (!props.open || props.mode !== 'profile') return
    if (rulesets.length > 0) return
    let mounted = true
    void rulesetService
      .list(true)
      .then((list) => {
        if (!mounted) return
        setRulesets(list)
        const def = list.find((r) => r.isDefault) ?? list[0]
        if (def) setSelectedRulesetId(def.id)
      })
      .catch(() => {
        // Keep empty state gracefully if ruleset load fails
      })
    return () => {
      mounted = false
    }
  }, [props.open, props.mode, rulesets.length])

  const matchData = useMemo(() => {
    if (props.mode !== 'match') return null
    const st = props.state
    const is3v3 = st.format === '3v3'
    const players: SimPlayerSource[] = []
    if (is3v3) {
      for (const sideKey of ['blue', 'red'] as const) {
        const prefix = sideKey === 'blue' ? 'BLUE' : 'RED'
        for (const m of st.sides[sideKey].members ?? []) {
          if (m.player) {
            players.push({
              id: `${sideKey}-${m.slotIndex}`,
              label: `${prefix} · P${m.slotIndex + 1} · ${m.player.displayName}`,
              ownedCharacters: m.ownedCharacters,
            })
          }
        }
      }
    } else {
      for (const sideKey of ['blue', 'red'] as const) {
        const p = st.sides[sideKey].player
        if (p) {
          players.push({
            id: sideKey,
            label: `${sideKey === 'blue' ? 'BLUE' : 'RED'} · ${p.displayName}`,
            ownedCharacters: st.sides[sideKey].ownedCharacters,
          })
        }
      }
    }

    const pickedSlugs = new Set<string>()
    const bannedSlugs = new Set<string>()
    for (const sideKey of ['blue', 'red'] as const) {
      for (const b of st.sides[sideKey].bans) {
        if (b) bannedSlugs.add(b)
      }
      for (const p of st.sides[sideKey].picks) {
        pickedSlugs.add(p.characterSlug)
      }
    }

    const quickLoadPresets: SimPreset[] = []
    const toSimSlot = (p: MatchState['sides']['blue']['picks'][number]): Omit<SimSlot, 'id'> => ({
      characterSlug: p.characterSlug,
      constellation: p.constellation,
      charCustomCostId: p.characterCustomCostId ?? null,
      weaponSlug: p.weaponSlug ?? null,
      refinement: p.refinement ?? 1,
      weaponCustomCostId: p.weaponCustomCostId ?? null,
    })

    const targetSide: MatchSide = props.mySide ?? 'blue'
    const targetSideState = st.sides[targetSide]
    if (is3v3) {
      const order = normalizeLineup(targetSideState.picks.length, targetSideState.lineup)
      if (targetSideState.picks.length > 0) {
        for (let roomIdx = 0; roomIdx < 3; roomIdx += 1) {
          const roomPicks = order
            .slice(roomIdx * 8, roomIdx * 8 + 8)
            .map((i) => targetSideState.picks[i])
            .filter(Boolean)
          if (roomPicks.length > 0) {
            quickLoadPresets.push({
              id: `room-${roomIdx}`,
              label: t('cost.sim.loadRoom', { n: roomIdx + 1 }),
              slots: roomPicks.map(toSimSlot),
            })
          }
        }
        quickLoadPresets.push({
          id: 'team-all',
          label: t('cost.sim.loadWholeTeam'),
          slots: targetSideState.picks.map(toSimSlot),
        })
      }
    } else {
      for (const sideKey of ['blue', 'red'] as const) {
        if (st.sides[sideKey].picks.length > 0) {
          quickLoadPresets.push({
            id: `side-${sideKey}`,
            label: sideKey === 'blue' ? t('cost.sim.loadBlueTeam') : t('cost.sim.loadRedTeam'),
            slots: st.sides[sideKey].picks.map(toSimSlot),
          })
        }
      }
    }

    return {
      is3v3,
      players,
      pickedSlugs,
      bannedSlugs,
      quickLoadPresets,
      costRules: st.ruleset.costRules,
      rulesetName: st.rulesetName,
    }
  }, [props, t])

  const effectiveRuleset: RuleSet | null = useMemo(() => {
    if (props.mode !== 'profile') return null
    return rulesets.find((r) => r.id === selectedRulesetId) ?? rulesets[0] ?? null
  }, [props.mode, rulesets, selectedRulesetId])

  const activeCostRules: CostRules | null =
    props.mode === 'match'
      ? matchData?.costRules ?? null
      : effectiveRuleset?.config.costRules ?? null

  const activePlayers: SimPlayerSource[] =
    props.mode === 'match'
      ? matchData?.players ?? []
      : [
          {
            id: 'profile-owner',
            label: props.playerName,
            ownedCharacters: props.ownedCharacters,
          },
        ]

  const resolvedPlayer =
    activePlayers.find((p) => p.id === selectedPlayerKey) ?? activePlayers[0] ?? null

  const handleAddToSimulator = (characterSlug: string, constellation: number) => {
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
    setActiveTab('simulator')
  }

  const rulesLookupChars = useMemo(() => {
    if (!activeCostRules || rulesLookupKind !== 'chars') return []
    const q = rulesSearch.trim()
    return COST_CHARACTERS.filter((c) => !q || matchesCharacterQuery(c, q))
  }, [activeCostRules, rulesLookupKind, rulesSearch])

  const rulesLookupWeapons = useMemo(() => {
    if (!activeCostRules || rulesLookupKind !== 'weapons') return []
    const q = rulesSearch.trim()
    return WEAPONS_LIST.filter((w) => !q || matchesWeaponQuery(w, q))
  }, [activeCostRules, rulesLookupKind, rulesSearch])

  const title =
    props.mode === 'match'
      ? t('cost.dialog.matchTitle', { code: props.state.code })
      : t('cost.dialog.profileTitle', { name: props.playerName })

  const description =
    props.mode === 'match'
      ? t('cost.dialog.matchDesc', {
          ruleset: props.state.rulesetName,
          mode: props.state.format === '3v3' ? '3v3 · BETA' : (props.state.format ?? 'bo1').toUpperCase(),
        })
      : t('cost.dialog.profileDesc')

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={title}
      description={description}
      className="max-w-5xl"
    >
      <div className="flex flex-col gap-4">
        {props.mode === 'profile' && (
          <label className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="font-semibold text-text">{t('lobby.selectRuleset')}</span>
            <select
              value={effectiveRuleset?.id ?? ''}
              onChange={(e) => setSelectedRulesetId(e.target.value)}
              className="h-9 min-w-56 flex-1 rounded-lg border border-line bg-bg/60 px-3 text-sm text-text focus:border-gold focus:outline-none"
            >
              {rulesets.map((rs) => (
                <option key={rs.id} value={rs.id}>
                  {rs.name}
                  {rs.isDefault ? ` (${t('lobby.defaultBadge')})` : ''}
                </option>
              ))}
            </select>
          </label>
        )}

        {!activeCostRules ? (
          <div className="rounded-lg border border-line bg-bg/40 p-6 text-center text-sm text-muted">
            {t('common.loading')}
          </div>
        ) : (
          <Tabs.Root
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as 'inventory' | 'simulator' | 'ruleset')}
            className="flex flex-col gap-4"
          >
            <Tabs.List className="flex flex-wrap gap-1 rounded-lg border border-line bg-bg/60 p-1">
              <Tabs.Trigger
                value="inventory"
                className="cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold text-muted transition data-[state=active]:bg-gold data-[state=active]:text-bg"
              >
                {t('cost.dialog.tabInventory')}
              </Tabs.Trigger>
              <Tabs.Trigger
                value="simulator"
                className="cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold text-muted transition data-[state=active]:bg-gold data-[state=active]:text-bg"
              >
                {t('cost.dialog.tabSimulator')}
                {simSlots.length > 0 ? ` (${simSlots.length})` : ''}
              </Tabs.Trigger>
              {props.mode === 'match' && (
                <Tabs.Trigger
                  value="ruleset"
                  className="cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold text-muted transition data-[state=active]:bg-gold data-[state=active]:text-bg"
                >
                  {t('cost.dialog.tabRuleset')}
                </Tabs.Trigger>
              )}
            </Tabs.List>

            <Tabs.Content value="inventory" className="flex flex-col gap-3">
              {activePlayers.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {activePlayers.map((p) => {
                    const active = resolvedPlayer?.id === p.id
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPlayerKey(p.id)}
                        className={cn(
                          'cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition',
                          active
                            ? p.id.startsWith('blue')
                              ? 'border-hydro bg-hydro/15 text-hydro'
                              : 'border-danger bg-danger/15 text-danger'
                            : 'border-line bg-bg/50 text-muted hover:text-text',
                        )}
                      >
                        {p.label}
                      </button>
                    )
                  })}
                </div>
              )}

              {resolvedPlayer ? (
                <PlayerInventoryCostTable
                  costRules={activeCostRules}
                  ownedCharacters={resolvedPlayer.ownedCharacters}
                  pickedSlugs={props.mode === 'match' ? matchData?.pickedSlugs : undefined}
                  bannedSlugs={props.mode === 'match' ? matchData?.bannedSlugs : undefined}
                  onAddToSimulator={handleAddToSimulator}
                />
              ) : (
                <div className="rounded-lg border border-line bg-bg/40 p-6 text-center text-sm text-muted">
                  {t('cost.table.emptyInventory')}
                </div>
              )}
            </Tabs.Content>

            <Tabs.Content value="simulator">
              <CostSimulatorPanel
                costRules={activeCostRules}
                defaultMode={props.mode === 'match' && matchData?.is3v3 ? '3v3' : '1v1'}
                lockMode={props.mode === 'match'}
                players={activePlayers}
                quickLoadPresets={props.mode === 'match' ? matchData?.quickLoadPresets ?? [] : []}
                slots={simSlots}
                onChangeSlots={setSimSlots}
              />
            </Tabs.Content>

            {props.mode === 'match' && (
              <Tabs.Content value="ruleset" className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-line bg-bg/60 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setRulesLookupKind('chars')}
                      className={cn(
                        'cursor-pointer rounded-md px-3 py-1 font-semibold transition',
                        rulesLookupKind === 'chars' ? 'bg-gold text-bg' : 'text-muted hover:text-text',
                      )}
                    >
                      {t('rules.tab.characters', { count: COST_CHARACTERS.length })}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRulesLookupKind('weapons')}
                      className={cn(
                        'cursor-pointer rounded-md px-3 py-1 font-semibold transition',
                        rulesLookupKind === 'weapons' ? 'bg-gold text-bg' : 'text-muted hover:text-text',
                      )}
                    >
                      {t('rules.tab.weapons', { count: WEAPONS_LIST.length })}
                    </button>
                  </div>
                  <input
                    type="search"
                    value={rulesSearch}
                    onChange={(e) => setRulesSearch(e.target.value)}
                    placeholder={
                      rulesLookupKind === 'chars' ? t('rules.searchChar') : t('rules.searchWeapon')
                    }
                    className="h-9 min-w-44 flex-1 rounded-lg border border-line bg-bg/60 px-3 text-sm text-text focus:border-gold focus:outline-none"
                  />
                </div>

                <div className="max-h-[26rem] overflow-auto rounded-lg border border-line">
                  {rulesLookupKind === 'chars' ? (
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-panel-2 text-muted">
                        <tr>
                          <th className="px-3 py-2">{t('rules.table.character', { count: rulesLookupChars.length })}</th>
                          {[0, 1, 2, 3, 4, 5, 6].map((c) => (
                            <th key={c} className="px-2 py-2 text-center">C{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/50">
                        {rulesLookupChars.map((c) => (
                          <tr key={c.slug}>
                            <td className="px-3 py-1.5 font-medium text-text">
                              <div className="flex items-center gap-2">
                                <img src={c.icon} alt="" loading="lazy" className="size-6 rounded object-cover" />
                                <span>{getCharacterName(c, locale)}</span>
                              </div>
                            </td>
                            {[0, 1, 2, 3, 4, 5, 6].map((lvl) => {
                              const val = calcCharacterCost(c.slug, lvl, activeCostRules)
                              return (
                                <td
                                  key={lvl}
                                  className={cn(
                                    'px-2 py-1.5 text-center font-mono',
                                    val > 0 ? 'font-semibold text-gold-strong' : 'text-muted/60',
                                  )}
                                >
                                  {formatCost(val)}
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-panel-2 text-muted">
                        <tr>
                          <th className="px-3 py-2">{t('rules.table.weapon', { count: rulesLookupWeapons.length })}</th>
                          <th className="px-2 py-2 text-center">{t('rules.table.cost')}</th>
                          {[1, 2, 3, 4, 5].map((r) => (
                            <th key={r} className="px-2 py-2 text-center">R{r}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/50">
                        {rulesLookupWeapons.map((w) => {
                          const wCost = calcWeaponCost(w.slug, activeCostRules)
                          return (
                            <tr key={w.slug}>
                              <td className="px-3 py-1.5 font-medium text-text">
                                <div className="flex items-center gap-2">
                                  <img src={w.icon} alt="" loading="lazy" className="size-6 rounded object-contain" />
                                  <span>{getWeaponName(w, locale)}</span>
                                </div>
                              </td>
                              <td
                                className={cn(
                                  'px-2 py-1.5 text-center font-mono',
                                  wCost > 0 ? 'font-semibold text-gold-strong' : 'text-muted/60',
                                )}
                              >
                                {formatCost(wCost)}
                              </td>
                              {[1, 2, 3, 4, 5].map((r) => {
                                const sec = calcWeaponRefinementSeconds(w.slug, r, activeCostRules)
                                return (
                                  <td
                                    key={r}
                                    className={cn(
                                      'px-2 py-1.5 text-center font-mono',
                                      sec > 0 ? 'font-semibold text-pyro' : 'text-muted/60',
                                    )}
                                  >
                                    {sec > 0 ? `+${formatSeconds(sec)}` : '0s'}
                                  </td>
                                )
                              })}
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </Tabs.Content>
            )}
          </Tabs.Root>
        )}
      </div>
    </Dialog>
  )
}
