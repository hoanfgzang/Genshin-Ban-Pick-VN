import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { FullPageSpinner } from '@/components/ui/Spinner'
import { toast } from '@/components/ui/toast'
import type { RuleSet } from '@/domain/ruleset'
import { errorMessage, useAuthStore } from '@/features/auth/authStore'
import { RuleSetEditor } from '@/features/rules/RuleSetEditor'
import { RuleSetViewer } from '@/features/rules/RuleSetViewer'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { rulesetService } from '@/services'

export function RulesPage() {
  const { t } = useT()
  const user = useAuthStore((s) => s.user)
  const isAdmin = user?.role === 'admin'

  const [rulesets, setRulesets] = useState<RuleSet[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState<{
    open: boolean
    target: RuleSet | null
    template: RuleSet | null
  }>({
    open: false,
    target: null,
    template: null,
  })

  useEffect(() => {
    let mounted = true
    void rulesetService
      .list(false)
      .then((list) => {
        if (!mounted) return
        setRulesets(list)
        setSelectedId((prev) => prev ?? list[0]?.id ?? null)
      })
      .catch((err) => {
        if (mounted) toast.error(errorMessage(err))
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  if (loading) return <FullPageSpinner label={t('rules.loading')} />

  const selected = rulesets.find((r) => r.id === selectedId) ?? rulesets[0] ?? null

  const handleSaved = async (saved: RuleSet) => {
    const fresh = await rulesetService.list(false)
    setRulesets(fresh)
    setSelectedId(saved.id)
    setEditing({ open: false, target: null, template: null })
  }

  const handleDelete = async (rs: RuleSet) => {
    if (!window.confirm(t('rules.confirmDelete', { name: rs.name }))) return
    try {
      await rulesetService.remove(rs.id)
      const fresh = await rulesetService.list(false)
      setRulesets(fresh)
      setSelectedId(fresh[0]?.id ?? null)
      toast.success(t('rules.deletedToast'))
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gold-strong">{t('rules.pageTitle')}</h1>
          <p className="text-sm text-muted">{t('rules.pageDesc')}</p>
        </div>

        {isAdmin && !editing.open && (
          <div className="flex flex-wrap gap-2">
            {selected && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditing({ open: true, target: selected, template: null })}
                >
                  {t('rules.editBtn')}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditing({ open: true, target: null, template: selected })}
                >
                  {t('rules.cloneBtn')}
                </Button>
                {rulesets.length > 1 && (
                  <Button size="sm" variant="danger" onClick={() => handleDelete(selected)}>
                    {t('rules.deleteBtn')}
                  </Button>
                )}
              </>
            )}
            <Button
              size="sm"
              variant="primary"
              onClick={() => setEditing({ open: true, target: null, template: null })}
            >
              {t('rules.createBtn')}
            </Button>
          </div>
        )}
      </div>

      {!editing.open && rulesets.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {rulesets.map((rs) => (
            <button
              key={rs.id}
              type="button"
              onClick={() => setSelectedId(rs.id)}
              className={cn(
                'cursor-pointer rounded-lg border px-3.5 py-2 text-left text-sm transition',
                rs.id === selected?.id
                  ? 'border-gold bg-gold/15 font-semibold text-gold-strong'
                  : 'border-line bg-panel text-muted hover:border-gold/40 hover:text-text',
              )}
            >
              <span>{rs.name}</span>
              {rs.isDefault && (
                <span className="ml-2 rounded bg-black/30 px-1.5 py-0.5 text-[10px]">
                  {t('rules.defaultBadge')}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {editing.open ? (
        <RuleSetEditor
          key={editing.target?.id ?? (editing.template ? `clone-${editing.template.id}` : 'new')}
          initial={editing.target}
          template={editing.template}
          existingRulesets={rulesets}
          onCancel={() => setEditing({ open: false, target: null, template: null })}
          onSaved={handleSaved}
        />
      ) : selected ? (
        <RuleSetViewer ruleset={selected} />
      ) : (
        <div className="panel p-8 text-center text-muted">{t('rules.empty')}</div>
      )}
    </div>
  )
}
