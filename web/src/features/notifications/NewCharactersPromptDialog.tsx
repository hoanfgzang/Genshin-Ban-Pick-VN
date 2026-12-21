import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { toast } from '@/components/ui/toast'
import { mergeDynamicCharacters } from '@/domain/characters'
import {
  CONSTELLATIONS,
  LEVELS,
  type Constellation,
  type Level,
} from '@/domain/inventory'
import { errorMessage, useAuthStore } from '@/features/auth/authStore'
import { useInventoryStore } from '@/features/inventory/inventoryStore'
import { useT } from '@/i18n'
import type { NewCharacterNoticeItem } from '@/services'
import { inventoryService } from '@/services'
import { useNotificationStore } from './notificationStore'

interface SelectionEntry {
  checked: boolean
  constellation: Constellation
  level: Level
}

function localizedNoticeName(item: NewCharacterNoticeItem, locale: string): string {
  const names = item.names
  if (names) {
    if (locale === 'vi' && names.vi) return names.vi
    if (locale === 'ko' && names.ko) return names.ko
    if (locale === 'en' && names.en) return names.en
  }
  return item.name
}

export function NewCharactersPromptDialog() {
  const { t, locale } = useT()
  const user = useAuthStore((s) => s.user)
  const notice = useNotificationStore((s) => s.activeNewCharsNotice)
  const respond = useNotificationStore((s) => s.respond)
  const dismissNotice = useNotificationStore((s) => s.dismissNewCharsNotice)

  const characters = notice?.characters ?? []
  const [selections, setSelections] = useState<Record<string, SelectionEntry>>({})
  const [busy, setBusy] = useState<'add' | 'dismiss' | null>(null)

  if (!notice || !user || user.isGuest || characters.length === 0) return null

  const getEntry = (slug: string): SelectionEntry =>
    selections[slug] ?? { checked: false, constellation: 0, level: 90 }

  const updateEntry = (slug: string, patch: Partial<SelectionEntry>) => {
    setSelections((prev) => {
      const current = prev[slug] ?? { checked: false, constellation: 0, level: 90 }
      return { ...prev, [slug]: { ...current, ...patch } }
    })
  }

  const selectedSlugs = characters
    .map((c) => c.slug)
    .filter((slug) => getEntry(slug).checked)

  const handleAdd = async () => {
    if (selectedSlugs.length === 0) {
      toast.info(t('notifications.newChars.noneSelected'))
      return
    }
    setBusy('add')
    try {
      mergeDynamicCharacters(
        characters.map((c) => ({
          id: c.slug,
          slug: c.slug,
          name: c.name,
          names: {
            vi: c.names?.vi ?? c.name,
            en: c.names?.en ?? c.name,
            ko: c.names?.ko ?? c.name,
          },
          rarity: c.rarity === 4 ? 4 : 5,
          element: (c.element as never) ?? null,
          weapon: (c.weapon as never) ?? 'sword',
          region: null,
          release: c.release ?? null,
          icon: c.icon,
          card: null,
        })),
      )

      const invStore = useInventoryStore.getState()
      let nextInv =
        invStore.userId === user.id && invStore.status === 'ready'
          ? invStore.inventory
          : await inventoryService.get(user.id)

      const nextCharacters = { ...nextInv.characters }
      for (const slug of selectedSlugs) {
        const entry = getEntry(slug)
        nextCharacters[slug] = {
          slug,
          constellation: entry.constellation,
          level: entry.level,
        }
      }
      nextInv = {
        ...nextInv,
        characters: nextCharacters,
        updatedAt: new Date().toISOString(),
      }

      await inventoryService.save(user.id, nextInv)
      if (useInventoryStore.getState().userId === user.id) {
        useInventoryStore.setState({ inventory: nextInv, status: 'ready', saveState: 'saved' })
      }
      await respond(notice.id, 'add')
      toast.success(
        t('notifications.newChars.addedToast', { count: selectedSlugs.length }),
      )
      setSelections({})
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const handleDismiss = async () => {
    setBusy('dismiss')
    try {
      await respond(notice.id, 'dismiss')
      toast.info(t('notifications.newChars.dismissedToast'))
      setSelections({})
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog
      open={Boolean(notice)}
      onOpenChange={(open) => {
        if (!open && busy === null) dismissNotice()
      }}
      title={t('notifications.newChars.dialogTitle')}
      description={t('notifications.newChars.dialogDesc')}
      className="max-w-lg"
      footer={
        <>
          <Button
            variant="secondary"
            loading={busy === 'dismiss'}
            disabled={busy !== null}
            onClick={handleDismiss}
          >
            {t('notifications.newChars.skipBtn')}
          </Button>
          <Button
            variant="primary"
            loading={busy === 'add'}
            disabled={busy !== null || selectedSlugs.length === 0}
            onClick={handleAdd}
          >
            {t('notifications.newChars.confirmAddBtn', { count: selectedSlugs.length })}
          </Button>
        </>
      }
    >
      <div className="space-y-2.5">
        {characters.map((char) => {
          const entry = getEntry(char.slug)
          const displayName = localizedNoticeName(char, locale)
          return (
            <div
              key={char.slug}
              className="flex flex-col gap-2 rounded-lg border border-line/70 bg-panel-2/70 p-2.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={entry.checked}
                  onChange={(e) => updateEntry(char.slug, { checked: e.target.checked })}
                  className="size-4 accent-gold"
                />
                <img
                  src={char.icon}
                  alt={displayName}
                  className="size-10 rounded-md border border-line/80 bg-bg object-cover"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-text">{displayName}</p>
                  <p className="text-[11px] text-muted">
                    {char.rarity}★ · {(char.element ?? '—').toUpperCase()} · {char.weapon.toUpperCase()}
                  </p>
                </div>
              </label>

              {entry.checked && (
                <div className="flex items-center gap-2 pl-6 sm:pl-0">
                  <select
                    aria-label={`${displayName} constellation`}
                    value={entry.constellation}
                    onChange={(e) =>
                      updateEntry(char.slug, {
                        constellation: Number(e.target.value) as Constellation,
                      })
                    }
                    className="rounded-md border border-line bg-bg px-2 py-1 text-xs text-text"
                  >
                    {CONSTELLATIONS.map((c) => (
                      <option key={c} value={c}>
                        C{c}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`${displayName} level`}
                    value={entry.level}
                    onChange={(e) =>
                      updateEntry(char.slug, {
                        level: Number(e.target.value) as Level,
                      })
                    }
                    className="rounded-md border border-line bg-bg px-2 py-1 text-xs text-text"
                  >
                    {LEVELS.map((lv) => (
                      <option key={lv} value={lv}>
                        Lv {lv}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </Dialog>
  )
}
