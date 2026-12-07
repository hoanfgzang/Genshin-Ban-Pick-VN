import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import type { RuleSet } from '@/domain/ruleset'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'

export type CopyScope = 'cost_all' | 'cost_characters' | 'cost_weapons' | 'full_config'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  rulesets: RuleSet[]
  currentId?: string | null
  onApply: (source: RuleSet, scope: CopyScope) => void
}

export function CopyRuleSetDialog({
  open,
  onOpenChange,
  rulesets,
  currentId,
  onApply,
}: Props) {
  const { t } = useT()
  const candidates = rulesets.filter((r) => r.id !== currentId)
  const pool = candidates.length > 0 ? candidates : rulesets

  const [selectedId, setSelectedId] = useState<string>(() => pool[0]?.id ?? '')
  const [scope, setScope] = useState<CopyScope>('cost_all')

  const scopeOptions: ReadonlyArray<{ value: CopyScope; label: string; description: string }> = [
    {
      value: 'cost_all',
      label: t('rules.copy.scope.cost_all.label'),
      description: t('rules.copy.scope.cost_all.desc'),
    },
    {
      value: 'cost_characters',
      label: t('rules.copy.scope.cost_characters.label'),
      description: t('rules.copy.scope.cost_characters.desc'),
    },
    {
      value: 'cost_weapons',
      label: t('rules.copy.scope.cost_weapons.label'),
      description: t('rules.copy.scope.cost_weapons.desc'),
    },
    {
      value: 'full_config',
      label: t('rules.copy.scope.full_config.label'),
      description: t('rules.copy.scope.full_config.desc'),
    },
  ]

  const effectiveId = pool.some((r) => r.id === selectedId) ? selectedId : (pool[0]?.id ?? '')
  const source = pool.find((r) => r.id === effectiveId) ?? null

  const summarize = (rs: RuleSet) => {
    const cr = rs.config.costRules
    const charOv = Object.keys(cr.characterOverrides).length
    const charCustom = Object.values(cr.characterCustomCosts ?? {}).reduce((s, a) => s + a.length, 0)
    const weapOv = new Set([
      ...Object.keys(cr.weaponCostOverrides),
      ...Object.keys(cr.weaponRefinementOverrides),
    ]).size
    const weapCustom = Object.values(cr.weaponCustomCosts ?? {}).reduce((s, a) => s + a.length, 0)
    return t('rules.copy.summary', {
      charOv,
      charCustom: charCustom > 0 ? t('rules.copy.summaryCharCustom', { count: charCustom }) : '',
      weapOv,
      weapCustom: weapCustom > 0 ? t('rules.copy.summaryWeapCustom', { count: weapCustom }) : '',
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('rules.copy.title')}
      description={t('rules.copy.desc')}
      className="max-w-lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            disabled={!source}
            onClick={() => {
              if (!source) return
              onApply(source, scope)
              onOpenChange(false)
            }}
          >
            {t('rules.copy.applyBtn')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-xs">
          <span className="font-semibold text-text">{t('rules.copy.sourceLabel')}</span>
          <select
            value={effectiveId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="h-10 rounded-lg border border-line bg-bg/70 px-3 text-sm text-text focus:border-gold focus:outline-none"
          >
            {pool.map((rs) => (
              <option key={rs.id} value={rs.id}>
                {rs.name}
                {rs.isDefault ? ` (${t('rules.defaultBadge')})` : ''}
              </option>
            ))}
          </select>
          {source && (
            <span className="text-[11px] text-muted">{summarize(source)}</span>
          )}
        </label>

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-text">{t('rules.copy.scopeLabel')}</span>
          <div className="flex flex-col gap-2">
            {scopeOptions.map((opt) => (
              <label
                key={opt.value}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition',
                  scope === opt.value
                    ? 'border-gold bg-gold/10'
                    : 'border-line bg-bg/40 hover:border-gold/40',
                )}
              >
                <input
                  type="radio"
                  name="copy-scope"
                  checked={scope === opt.value}
                  onChange={() => setScope(opt.value)}
                  className="mt-0.5 size-4 accent-[var(--color-gold)]"
                />
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold text-text">{opt.label}</span>
                  <span className="text-[11px] text-muted">{opt.description}</span>
                </div>
              </label>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  )
}
