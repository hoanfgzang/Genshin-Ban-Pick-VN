import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { FullPageSpinner } from '@/components/ui/Spinner'
import { toast } from '@/components/ui/toast'
import type { Character } from '@/domain/character'
import { CHARACTERS } from '@/domain/characters'
import { toggleOwned, type Inventory } from '@/domain/inventory'
import { useAuthStore } from '@/features/auth/authStore'
import { BulkActions } from '@/features/inventory/BulkActions'
import { CharacterEditor } from '@/features/inventory/CharacterEditor'
import { CharacterGrid } from '@/features/inventory/CharacterGrid'
import { InventoryFilters } from '@/features/inventory/InventoryFilters'
import { useInventoryStore } from '@/features/inventory/inventoryStore'
import { InventorySummary } from '@/features/inventory/InventorySummary'
import { useFilteredCharacters } from '@/features/inventory/useFilteredCharacters'
import { usePreferencesStore } from '@/features/settings/preferencesStore'
import { useT } from '@/i18n'
import { mockInventoryService } from '@/services/mock/inventoryService'

export function ProfilePage() {
  const { t } = useT()
  const user = useAuthStore((s) => s.user)
  const inventory = useInventoryStore((s) => s.inventory)
  const status = useInventoryStore((s) => s.status)
  const saveState = useInventoryStore((s) => s.saveState)
  const load = useInventoryStore((s) => s.load)
  const update = useInventoryStore((s) => s.update)
  const replace = useInventoryStore((s) => s.replace)

  const [mode, setMode] = useState<'edit' | 'quick'>(
    () => usePreferencesStore.getState().defaultInventoryMode,
  )
  const [editingSlug, setEditingSlug] = useState<string | null>(null)
  const [guestBackup, setGuestBackup] = useState<Inventory | null>(null)

  useEffect(() => {
    if (user?.id) void load(user.id)
  }, [user?.id, load])

  useEffect(() => {
    if (!user || user.isGuest) return
    let mounted = true
    void mockInventoryService.get('guest').then((inv) => {
      if (mounted && Object.keys(inv.characters).length > 0) {
        setGuestBackup(inv)
      }
    })
    return () => {
      mounted = false
    }
  }, [user])

  const { filter, setFilter, resetFilter, characters, isFiltered } = useFilteredCharacters(inventory)

  const visibleSlugs = useMemo(() => characters.map((c) => c.slug), [characters])
  const editingIndex = editingSlug ? characters.findIndex((c) => c.slug === editingSlug) : -1
  const editingCharacter = editingIndex >= 0 ? characters[editingIndex] : null

  if (!user) return null
  if (status !== 'ready') return <FullPageSpinner label={t('inventory.loading')} />

  const ownedCount = Object.keys(inventory.characters).length

  const handleSelect = (c: Character) => {
    if (mode === 'quick') {
      update((inv) => toggleOwned(inv, c.slug))
      return
    }
    setEditingSlug(c.slug)
  }

  const importFromGuest = () => {
    if (!guestBackup) return
    replace({ ...guestBackup, updatedAt: new Date().toISOString() })
    setGuestBackup(null)
    toast.success(t('inventory.syncGuestSuccess'))
  }

  return (
    <div className="flex flex-col gap-5">
      <InventorySummary user={user} inventory={inventory} saveState={saveState} />

      {ownedCount === 0 && (
        <div className="panel flex flex-wrap items-center justify-between gap-3 border-gold/30 bg-gold/5 px-4 py-3 text-sm">
          <p className="text-text/90">
            {t('inventory.emptyBannerPrefix')}{' '}
            <strong>{t('inventory.mode.quick')}</strong> {t('inventory.emptyBannerMid')}{' '}
            <strong>{t('inventory.ownAllFourStars')}</strong>.
          </p>
          <div className="flex flex-wrap gap-2">
            {guestBackup && (
              <Button size="sm" variant="secondary" onClick={importFromGuest}>
                {t('inventory.syncFromGuestBtn', {
                  count: Object.keys(guestBackup.characters).length,
                })}
              </Button>
            )}
            {mode !== 'quick' && (
              <Button size="sm" variant="primary" onClick={() => setMode('quick')}>
                {t('inventory.enableQuickBtn')}
              </Button>
            )}
          </div>
        </div>
      )}

      <section className="panel flex flex-col gap-4 p-4" aria-label={t('inventory.controlsAria')}>
        <InventoryFilters filter={filter} onChange={setFilter} />
        <div className="h-px bg-line/70" />
        <BulkActions
          mode={mode}
          onModeChange={setMode}
          visibleSlugs={visibleSlugs}
          username={user.uid}
        />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          {t('inventory.showingPrefix')}{' '}
          <strong className="text-text">{characters.length}</strong>{' '}
          {t('inventory.showingSuffix', { total: CHARACTERS.length })}
        </span>
        <span>{mode === 'quick' ? t('inventory.quickHint') : t('inventory.editHint')}</span>
      </div>

      <CharacterGrid
        characters={characters}
        inventory={inventory}
        mode={mode}
        onSelect={handleSelect}
        onResetFilter={isFiltered ? resetFilter : undefined}
      />

      <CharacterEditor
        character={editingCharacter}
        onClose={() => setEditingSlug(null)}
        onPrev={editingIndex > 0 ? () => setEditingSlug(characters[editingIndex - 1].slug) : undefined}
        onNext={
          editingIndex >= 0 && editingIndex < characters.length - 1
            ? () => setEditingSlug(characters[editingIndex + 1].slug)
            : undefined
        }
      />
    </div>
  )
}
