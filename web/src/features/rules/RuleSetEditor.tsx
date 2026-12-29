import * as Tabs from '@radix-ui/react-tabs'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { toast } from '@/components/ui/toast'
import { COST_CHARACTER_BY_SLUG } from '@/domain/characters'
import { getWeaponCustomCostMode, round2 } from '@/domain/cost'
import {
  createDefault3v3TimerConfig,
  createDefaultRuleSetConfig,
  findInvalidDraftPhases,
  getEffective3v3Timers,
  type CharacterCustomCost,
  type RuleSet,
  type RuleSetConfig,
  type Team3v3TimerConfig,
  type TieBreakRule,
  type WeaponCustomCost,
} from '@/domain/ruleset'
import { WEAPON_BY_SLUG } from '@/domain/weapons'
import { errorMessage } from '@/features/auth/authStore'
import { getCharacterName, getTieBreakOptions, getWeaponName, useT } from '@/i18n'
import { rulesetService } from '@/services'
import { CharacterCostOverrides } from './CharacterCostOverrides'
import { CopyRuleSetDialog, type CopyScope } from './CopyRuleSetDialog'
import { CostMilestonesEditor } from './CostMilestonesEditor'
import { DraftStepsEditor } from './DraftStepsEditor'
import { WeaponCostOverrides } from './WeaponCostOverrides'

interface Props {
  initial: RuleSet | null
  template?: RuleSet | null
  existingRulesets?: RuleSet[]
  onCancel: () => void
  onSaved: (saved: RuleSet) => void
}

export function RuleSetEditor({
  initial,
  template = null,
  existingRulesets = [],
  onCancel,
  onSaved,
}: Props) {
  const { locale, t } = useT()
  const tieBreakOptions = getTieBreakOptions(locale)
  const seed = initial ?? template
  const [name, setName] = useState(
    initial
      ? initial.name
      : template
        ? t('rules.editor.copyName', { name: template.name })
        : t('rules.editor.defaultNewName'),
  )
  const [description, setDescription] = useState(seed?.description ?? '')
  const [isActive, setIsActive] = useState(initial ? initial.isActive : true)
  const [isDefault, setIsDefault] = useState(initial ? initial.isDefault : false)
  const [config, setConfig] = useState<RuleSetConfig>(() =>
    seed ? structuredClone(seed.config) : createDefaultRuleSetConfig(),
  )
  const [saving, setSaving] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)

  const handleApplyCopy = (source: RuleSet, scope: CopyScope) => {
    const srcConfig = structuredClone(source.config)
    if (scope === 'full_config') {
      setConfig(srcConfig)
    } else if (scope === 'cost_all') {
      setConfig((prev) => ({ ...prev, costRules: srcConfig.costRules }))
    } else if (scope === 'cost_characters') {
      setConfig((prev) => ({
        ...prev,
        costRules: {
          ...prev.costRules,
          defaultChar5Costs: srcConfig.costRules.defaultChar5Costs,
          defaultChar4Costs: srcConfig.costRules.defaultChar4Costs,
          characterOverrides: srcConfig.costRules.characterOverrides,
          characterCustomCosts: srcConfig.costRules.characterCustomCosts ?? {},
        },
      }))
    } else if (scope === 'cost_weapons') {
      setConfig((prev) => ({
        ...prev,
        costRules: {
          ...prev.costRules,
          defaultWeapon5Cost: srcConfig.costRules.defaultWeapon5Cost,
          defaultWeapon4Cost: srcConfig.costRules.defaultWeapon4Cost,
          defaultWeapon5RefinementSeconds: srcConfig.costRules.defaultWeapon5RefinementSeconds,
          defaultWeapon4RefinementSeconds: srcConfig.costRules.defaultWeapon4RefinementSeconds,
          weaponCostOverrides: srcConfig.costRules.weaponCostOverrides,
          weaponRefinementOverrides: srcConfig.costRules.weaponRefinementOverrides,
          weaponCustomCosts: srcConfig.costRules.weaponCustomCosts ?? {},
        },
      }))
    }
    toast.success(t('rules.editor.copiedToast', { name: source.name }))
  }

  const handleSave = async () => {
    if (name.trim().length < 2) {
      toast.error(t('rules.editor.nameMinError'))
      return
    }

    const invalidPhases = findInvalidDraftPhases(config.draftSteps)
    if (invalidPhases.length > 0) {
      const first = invalidPhases[0]
      toast.error(
        t('rules.steps.phaseInvalidItem', {
          phase: first.phaseNumber,
          blueBans: first.blueBans,
          redBans: first.redBans,
        }),
      )
      return
    }

    for (const [slug, items] of Object.entries(config.costRules.characterCustomCosts ?? {})) {
      if (items.some((item) => !item.note.trim())) {
        const charObj = COST_CHARACTER_BY_SLUG.get(slug)
        const charName = charObj ? getCharacterName(charObj, locale) : slug
        toast.error(t('rules.editor.charCustomNoteRequired', { name: charName }))
        return
      }
    }
    for (const [slug, items] of Object.entries(config.costRules.weaponCustomCosts ?? {})) {
      const weaponInfo = WEAPON_BY_SLUG.get(slug)
      const weaponName = weaponInfo ? getWeaponName(weaponInfo, locale) : slug
      const seenSigChars = new Set<string>()
      for (const item of items) {
        if (getWeaponCustomCostMode(item) === 'signature') {
          const charSlug = item.characterSlug?.trim() ?? ''
          if (!charSlug) {
            toast.error(t('rules.editor.sigCharRequired', { weapon: weaponName }))
            return
          }
          const charInfo = COST_CHARACTER_BY_SLUG.get(charSlug)
          if (!charInfo) {
            toast.error(t('rules.editor.sigCharInvalid', { weapon: weaponName, slug: charSlug }))
            return
          }
          const charDisplay = getCharacterName(charInfo, locale)
          if (weaponInfo && charInfo.weapon !== weaponInfo.weaponType) {
            toast.error(
              t('rules.editor.sigWeaponMismatch', { char: charDisplay, weapon: weaponName }),
            )
            return
          }
          if (seenSigChars.has(charSlug)) {
            toast.error(
              t('rules.editor.sigCharDuplicate', { weapon: weaponName, char: charDisplay }),
            )
            return
          }
          seenSigChars.add(charSlug)
          if (!item.constellationCosts || item.constellationCosts.length !== 7) {
            toast.error(
              t('rules.editor.sigCostsRequired', { weapon: weaponName, char: charDisplay }),
            )
            return
          }
        } else if (!item.note.trim()) {
          toast.error(t('rules.editor.weaponCustomNoteRequired', { weapon: weaponName }))
          return
        }
      }
    }

    setSaving(true)
    try {
      const prunedCharOverrides = Object.fromEntries(
        Object.entries(config.costRules.characterOverrides).filter(([slug]) =>
          COST_CHARACTER_BY_SLUG.has(slug),
        ),
      )
      const prunedCharCustom: Record<string, CharacterCustomCost[]> = Object.fromEntries(
        Object.entries(config.costRules.characterCustomCosts ?? {})
          .filter(([slug, items]) => COST_CHARACTER_BY_SLUG.has(slug) && items.length > 0)
          .map(([slug, items]) => [
            slug,
            items.map((item) => ({ ...item, note: item.note.trim() })),
          ]),
      )
      const prunedCostOverrides = Object.fromEntries(
        Object.entries(config.costRules.weaponCostOverrides).filter(([slug]) =>
          WEAPON_BY_SLUG.has(slug),
        ),
      )
      const prunedRefOverrides = Object.fromEntries(
        Object.entries(config.costRules.weaponRefinementOverrides).filter(([slug]) =>
          WEAPON_BY_SLUG.has(slug),
        ),
      )
      const prunedWeaponCustom: Record<string, WeaponCustomCost[]> = Object.fromEntries(
        Object.entries(config.costRules.weaponCustomCosts ?? {})
          .filter(([slug, items]) => WEAPON_BY_SLUG.has(slug) && items.length > 0)
          .map(([slug, items]) => [
            slug,
            items.map((item) => {
              if (getWeaponCustomCostMode(item) === 'signature') {
                const charSlug = item.characterSlug?.trim() ?? ''
                const charName = COST_CHARACTER_BY_SLUG.get(charSlug)?.name ?? charSlug
                const cCosts = (item.constellationCosts ?? Array(7).fill(item.cost)).map((v) =>
                  round2(Math.max(0, v)),
                )
                return {
                  id: item.id,
                  mode: 'signature' as const,
                  cost: cCosts[0] ?? 0,
                  refinementSeconds: item.refinementSeconds,
                  note: item.note.trim() || `Trấn ${charName}`,
                  characterSlug: charSlug,
                  constellationCosts: cCosts,
                }
              }
              return {
                id: item.id,
                mode: 'other' as const,
                cost: round2(Math.max(0, item.cost)),
                refinementSeconds: item.refinementSeconds,
                note: item.note.trim(),
                characterSlug: null,
                constellationCosts: null,
              }
            }),
          ]),
      )
      const cleanedConfig: RuleSetConfig = {
        ...config,
        team3v3Timers: getEffective3v3Timers(config),
        costRules: {
          ...config.costRules,
          characterOverrides: prunedCharOverrides,
          characterCustomCosts: prunedCharCustom,
          weaponCostOverrides: prunedCostOverrides,
          weaponRefinementOverrides: prunedRefOverrides,
          weaponCustomCosts: prunedWeaponCustom,
        },
      }
      const payload = {
        name: name.trim(),
        description: description.trim(),
        isActive,
        isDefault,
        config: cleanedConfig,
      }
      const saved = initial
        ? await rulesetService.update(initial.id, payload)
        : await rulesetService.create(payload)
      toast.success(initial ? t('rules.editor.updatedToast') : t('rules.editor.createdToast'))
      onSaved(saved)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="panel border-gold/40 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <h2 className="text-lg font-bold text-gold-strong">
            {initial
              ? t('rules.editor.titleEdit', { name: initial.name })
              : template
                ? t('rules.editor.titleClone', { name: template.name })
                : t('rules.editor.titleCreate')}
          </h2>
          <p className="text-xs text-muted">{t('rules.editor.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {existingRulesets.length > 0 && (
            <Button variant="secondary" onClick={() => setCopyOpen(true)} disabled={saving}>
              {t('rules.editor.copyFromBtn')}
            </Button>
          )}
          <Button variant="ghost" onClick={onCancel} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" onClick={handleSave} loading={saving}>
            {t('rules.editor.saveBtn')}
          </Button>
        </div>
      </div>

      <Tabs.Root defaultValue="general" className="flex flex-col gap-5">
        <Tabs.List className="flex flex-wrap gap-1 rounded-lg border border-line bg-bg/60 p-1">
          {[
            ['general', t('rules.editor.tab.general')],
            ['milestones', t('rules.editor.tab.milestones')],
            ['characters', t('rules.editor.tab.characters')],
            ['weapons', t('rules.editor.tab.weapons')],
          ].map(([val, label]) => (
            <Tabs.Trigger
              key={val}
              value={val}
              className="cursor-pointer rounded-md px-3 py-2 text-xs font-semibold text-muted transition data-[state=active]:bg-gold data-[state=active]:text-bg"
            >
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="general" className="flex flex-col gap-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label={t('rules.editor.nameLabel')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-text/90">{t('rules.editor.descLabel')}</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('rules.editor.descPlaceholder')}
                className="h-11 rounded-lg border border-line bg-bg/60 px-3 text-text focus:border-gold focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-text">{t('rules.editor.banSecondsLabel')}</span>
              <input
                type="number"
                min={0}
                max={600}
                value={config.banSeconds ?? config.perTurnSeconds}
                onChange={(e) => {
                  const val = Math.min(600, Math.max(0, Number(e.target.value) || 0))
                  setConfig({ ...config, banSeconds: val })
                }}
                className="h-9 rounded-lg border border-line bg-bg/60 px-3 text-sm text-text"
              />
              <span className="text-[11px] text-muted">{t('rules.editor.banSecondsHint')}</span>
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-text">{t('rules.editor.pickSecondsLabel')}</span>
              <input
                type="number"
                min={0}
                max={600}
                value={config.pickSeconds ?? config.perTurnSeconds}
                onChange={(e) => {
                  const val = Math.min(600, Math.max(0, Number(e.target.value) || 0))
                  setConfig({ ...config, pickSeconds: val, perTurnSeconds: val })
                }}
                className="h-9 rounded-lg border border-line bg-bg/60 px-3 text-sm text-text"
              />
              <span className="text-[11px] text-muted">{t('rules.editor.pickSecondsHint')}</span>
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-text">{t('rules.editor.weaponSecondsLabel')}</span>
              <input
                type="number"
                min={0}
                max={900}
                value={config.weaponPhaseSeconds}
                onChange={(e) =>
                  setConfig({ ...config, weaponPhaseSeconds: Math.max(0, Number(e.target.value) || 0) })
                }
                className="h-9 rounded-lg border border-line bg-bg/60 px-3 text-sm text-text"
              />
              <span className="text-[11px] text-muted">{t('rules.editor.weaponSecondsHint')}</span>
            </label>

            <div className="flex flex-col justify-center gap-2 rounded-lg border border-line bg-bg/40 px-3 py-2 text-xs">
              <label className="flex cursor-pointer items-center gap-2 select-none">
                <input
                  type="checkbox"
                  checked={config.allowDuplicatePick}
                  onChange={(e) => setConfig({ ...config, allowDuplicatePick: e.target.checked })}
                  className="size-4 accent-[var(--color-gold)]"
                />
                <span>{t('rules.editor.allowDuplicatePick')}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 select-none">
                <input
                  type="checkbox"
                  checked={Boolean(config.enableSignora)}
                  onChange={(e) => setConfig({ ...config, enableSignora: e.target.checked })}
                  className="size-4 accent-[var(--color-gold)]"
                />
                <span>{t('rules.editor.enableSignora')}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 select-none">
                <input
                  type="checkbox"
                  checked={Boolean(config.enableSupachai)}
                  onChange={(e) => setConfig({ ...config, enableSupachai: e.target.checked })}
                  className="size-4 accent-[var(--color-gold)]"
                />
                <span>{t('rules.editor.enableSupachai')}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 select-none">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="size-4 accent-[var(--color-gold)]"
                />
                <span>{t('rules.editor.isActive')}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 select-none">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="size-4 accent-[var(--color-gold)]"
                />
                <span>{t('rules.editor.isDefault')}</span>
              </label>
            </div>
          </div>

          <div className="grid gap-4 rounded-lg border border-line bg-bg/40 p-3.5 md:grid-cols-2">
            <div className="flex flex-col justify-center gap-1.5 text-xs">
              <label className="flex cursor-pointer items-center gap-2 font-semibold text-text select-none">
                <input
                  type="checkbox"
                  checked={config.useReserveTime ?? false}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      useReserveTime: e.target.checked,
                      reserveTimeSeconds: config.reserveTimeSeconds ?? 120,
                    })
                  }
                  className="size-4 accent-[var(--color-gold)]"
                />
                <span>{t('rules.editor.useReserveTime')}</span>
              </label>
              <p className="text-[11px] text-muted">{t('rules.editor.reserveTimeDesc')}</p>
            </div>

            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-text">{t('rules.editor.reserveTimeInputLabel')}</span>
              <input
                type="number"
                min={0}
                max={3600}
                disabled={!(config.useReserveTime ?? false)}
                value={config.reserveTimeSeconds ?? 120}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    reserveTimeSeconds: Math.min(3600, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
                className="h-9 max-w-xs rounded-lg border border-line bg-bg/60 px-3 text-sm text-text disabled:opacity-45"
              />
              <span className="text-[11px] text-muted">{t('rules.editor.reserveTimeInputHint')}</span>
            </label>
          </div>

          <div className="grid gap-4 rounded-lg border border-line bg-bg/40 p-3.5 md:grid-cols-2">
            <div className="flex flex-col justify-center gap-1 text-xs">
              <span className="font-semibold text-text">{t('rules.editor.overtimeTitle')}</span>
              <p className="text-[11px] text-muted">{t('rules.editor.overtimeDesc')}</p>
            </div>

            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-text">{t('rules.editor.overtimeInputLabel')}</span>
              <input
                type="number"
                min={0}
                max={3600}
                value={config.maxOvertimeSeconds ?? 600}
                onChange={(e) => {
                  const raw = Number(e.target.value)
                  const val = Number.isFinite(raw) ? Math.min(3600, Math.max(0, Math.trunc(raw))) : 0
                  setConfig({ ...config, maxOvertimeSeconds: val })
                }}
                className="h-9 max-w-xs rounded-lg border border-line bg-bg/60 px-3 text-sm text-text"
              />
              <span className="text-[11px] text-muted">
                {(config.maxOvertimeSeconds ?? 600) === 0
                  ? t('rules.editor.overtimeDisabled')
                  : t('rules.editor.overtimeHint', {
                      time: `${Math.floor((config.maxOvertimeSeconds ?? 600) / 60)}:${String((config.maxOvertimeSeconds ?? 600) % 60).padStart(2, '0')}`,
                    })}
              </span>
            </label>
          </div>

          {(() => {
            const t3 = getEffective3v3Timers(config)
            const updateT3 = (patch: Partial<Team3v3TimerConfig>) => {
              setConfig({
                ...config,
                team3v3Timers: { ...t3, ...patch },
              })
            }
            const fmtMinSec = (sec: number) =>
              `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
            return (
              <div className="flex flex-col gap-3 rounded-xl border border-amber-400/40 bg-amber-500/8 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
                        3v3 · BETA
                      </span>
                      <h3 className="text-sm font-bold text-gold-strong">
                        {t('rules.editor.team3v3TimerTitle')}
                      </h3>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">
                      {t('rules.editor.team3v3TimerDesc')}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => updateT3(createDefault3v3TimerConfig())}
                  >
                    {t('rules.editor.team3v3ResetBtn')}
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-text">
                      {t('rules.editor.team3v3BanLabel')}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={600}
                      value={t3.banSeconds}
                      onChange={(e) =>
                        updateT3({
                          banSeconds: Math.min(600, Math.max(0, Number(e.target.value) || 0)),
                        })
                      }
                      className="h-9 rounded-lg border border-line bg-bg/70 px-3 text-sm text-text"
                    />
                    <span className="text-[11px] text-muted">
                      {t3.banSeconds > 0 ? fmtMinSec(t3.banSeconds) : '∞'}
                    </span>
                  </label>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-text">
                      {t('rules.editor.team3v3PickLabel')}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={600}
                      value={t3.pickSeconds}
                      onChange={(e) =>
                        updateT3({
                          pickSeconds: Math.min(600, Math.max(0, Number(e.target.value) || 0)),
                        })
                      }
                      className="h-9 rounded-lg border border-line bg-bg/70 px-3 text-sm text-text"
                    />
                    <span className="text-[11px] text-muted">
                      {t3.pickSeconds > 0 ? fmtMinSec(t3.pickSeconds) : '∞'}
                    </span>
                  </label>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-text">
                      {t('rules.editor.team3v3WeaponLabel')}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={1800}
                      value={t3.weaponPhaseSeconds}
                      onChange={(e) =>
                        updateT3({
                          weaponPhaseSeconds: Math.min(
                            1800,
                            Math.max(0, Number(e.target.value) || 0),
                          ),
                        })
                      }
                      className="h-9 rounded-lg border border-line bg-bg/70 px-3 text-sm text-text"
                    />
                    <span className="text-[11px] text-muted">
                      {t3.weaponPhaseSeconds > 0 ? fmtMinSec(t3.weaponPhaseSeconds) : '∞'}
                    </span>
                  </label>

                  <div className="flex flex-col justify-center gap-1.5 rounded-lg border border-line/70 bg-bg/40 px-3 py-2 text-xs">
                    <label className="flex cursor-pointer items-center gap-2 font-semibold text-text select-none">
                      <input
                        type="checkbox"
                        checked={t3.useReserveTime}
                        onChange={(e) => updateT3({ useReserveTime: e.target.checked })}
                        className="size-4 accent-[var(--color-gold)]"
                      />
                      <span>{t('rules.editor.team3v3UseReserve')}</span>
                    </label>
                    <span className="text-[11px] text-muted">
                      {t('rules.editor.team3v3ReserveHint')}
                    </span>
                  </div>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-text">
                      {t('rules.editor.team3v3ReserveLabel')}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={3600}
                      disabled={!t3.useReserveTime}
                      value={t3.reserveTimeSeconds}
                      onChange={(e) =>
                        updateT3({
                          reserveTimeSeconds: Math.min(
                            3600,
                            Math.max(0, Number(e.target.value) || 0),
                          ),
                        })
                      }
                      className="h-9 rounded-lg border border-line bg-bg/70 px-3 text-sm text-text disabled:opacity-45"
                    />
                    <span className="text-[11px] text-muted">
                      {t3.useReserveTime ? fmtMinSec(t3.reserveTimeSeconds) : t('rules.stat.notUsed')}
                    </span>
                  </label>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-text">
                      {t('rules.editor.team3v3OvertimeLabel')}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={3600}
                      value={t3.maxOvertimeSeconds}
                      onChange={(e) =>
                        updateT3({
                          maxOvertimeSeconds: Math.min(
                            3600,
                            Math.max(0, Number(e.target.value) || 0),
                          ),
                        })
                      }
                      className="h-9 rounded-lg border border-line bg-bg/70 px-3 text-sm text-text"
                    />
                    <span className="text-[11px] text-muted">
                      {t3.maxOvertimeSeconds > 0
                        ? fmtMinSec(t3.maxOvertimeSeconds)
                        : t('rules.stat.unlimited')}
                    </span>
                  </label>
                </div>
              </div>
            )
          })()}

          <div className="rounded-lg border border-line bg-bg/40 p-3.5">
            <label className="flex flex-col gap-1.5 text-xs">
              <span className="font-semibold text-text">{t('rules.editor.tieBreakTitle')}</span>
              <select
                value={config.tieBreakRule ?? 'none'}
                onChange={(e) =>
                  setConfig({ ...config, tieBreakRule: e.target.value as TieBreakRule })
                }
                className="h-9 max-w-md rounded-lg border border-line bg-panel px-3 text-sm text-text focus:border-gold focus:outline-none"
              >
                {tieBreakOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <span className="text-[11px] text-muted">
                {
                  tieBreakOptions.find((o) => o.value === (config.tieBreakRule ?? 'none'))
                    ?.description
                }
              </span>
            </label>
          </div>

          <div className="rounded-xl border border-line bg-bg/30 p-4">
            <h3 className="mb-3 text-sm font-bold text-text">{t('rules.editor.draftStepsTitle')}</h3>
            <DraftStepsEditor
              steps={config.draftSteps}
              banSeconds={config.banSeconds ?? config.perTurnSeconds}
              pickSeconds={config.pickSeconds ?? config.perTurnSeconds}
              onChange={(draftSteps) => setConfig({ ...config, draftSteps })}
            />
          </div>
        </Tabs.Content>

        <Tabs.Content value="milestones">
          <CostMilestonesEditor
            costRules={config.costRules}
            onChange={(costRules) => setConfig({ ...config, costRules })}
          />
        </Tabs.Content>

        <Tabs.Content value="characters">
          <CharacterCostOverrides
            costRules={config.costRules}
            rulesetName={name}
            onChange={(costRules) => setConfig({ ...config, costRules })}
          />
        </Tabs.Content>

        <Tabs.Content value="weapons">
          <WeaponCostOverrides
            costRules={config.costRules}
            rulesetName={name}
            onChange={(costRules) => setConfig({ ...config, costRules })}
          />
        </Tabs.Content>
      </Tabs.Root>

      <CopyRuleSetDialog
        open={copyOpen}
        onOpenChange={setCopyOpen}
        rulesets={existingRulesets}
        currentId={initial?.id}
        onApply={handleApplyCopy}
      />
    </section>
  )
}
