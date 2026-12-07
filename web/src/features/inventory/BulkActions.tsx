import { useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Segmented } from '@/components/ui/Segmented'
import { toast } from '@/components/ui/toast'
import { CHARACTERS } from '@/domain/characters'
import {
  applyTravelerGenderChoice,
  bulkSetLevel,
  bulkSetOwned,
  diffInventory,
  exportInventory,
  getInventoryTravelerGender,
  LEVELS,
  parseInventory,
  type Inventory,
  type Level,
  type TravelerImportInfo,
} from '@/domain/inventory'
import { isTravelerGenderSlug, type TravelerGenderSlug } from '@/domain/traveler'
import { useT } from '@/i18n'
import { ImportGuideDialog } from './ImportGuideDialog'
import { useInventoryStore } from './inventoryStore'

interface Props {
  mode: 'edit' | 'quick'
  onModeChange: (m: 'edit' | 'quick') => void
  /** slug của các nhân vật đang hiển thị (sau lọc) */
  visibleSlugs: string[]
  username: string
}

const KNOWN_SLUGS = new Set(CHARACTERS.map((c) => c.slug))
const FOUR_STAR_SLUGS = CHARACTERS.filter((c) => c.rarity === 4).map((c) => c.slug)

export function BulkActions({ mode, onModeChange, visibleSlugs, username }: Props) {
  const { t } = useT()
  const inventory = useInventoryStore((s) => s.inventory)
  const update = useInventoryStore((s) => s.update)
  const replace = useInventoryStore((s) => s.replace)
  const fileRef = useRef<HTMLInputElement>(null)
  const [levelOpen, setLevelOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [level, setLevelValue] = useState<Level>(90)
  const [pending, setPending] = useState<{
    baseInv: Inventory
    travelerGender: TravelerGenderSlug
    travelerImport?: TravelerImportInfo
    unknown: string[]
    normalizedLevels: number
  } | null>(null)

  const modeOptions = [
    { value: 'edit' as const, label: t('inventory.mode.edit'), title: t('inventory.mode.editTitle') },
    { value: 'quick' as const, label: t('inventory.mode.quick'), title: t('inventory.mode.quickTitle') },
  ]
  const travelerGenderOptions: ReadonlyArray<{ value: TravelerGenderSlug; label: string }> = [
    { value: 'traveler-boy', label: t('inventory.travelerMaleOption') },
    { value: 'traveler-girl', label: t('inventory.travelerFemaleOption') },
  ]

  const hasBothTravelersVisible =
    visibleSlugs.includes('traveler-boy') && visibleSlugs.includes('traveler-girl')
  const count = hasBothTravelersVisible ? visibleSlugs.length - 1 : visibleSlugs.length
  const ownedTravelerVisible = visibleSlugs.some(
    (s) => isTravelerGenderSlug(s) && Boolean(inventory.characters[s]),
  )
    ? 1
    : 0
  const ownedNonTravelerVisible = visibleSlugs.filter(
    (s) => !isTravelerGenderSlug(s) && Boolean(inventory.characters[s]),
  ).length
  const ownedVisible = ownedNonTravelerVisible + ownedTravelerVisible
  const missingFourStars = FOUR_STAR_SLUGS.filter((s) => !(s in inventory.characters)).length

  const effectivePendingInv = pending
    ? pending.travelerImport
      ? applyTravelerGenderChoice(pending.baseInv, pending.travelerGender)
      : pending.baseInv
    : null
  const effectiveDiff = effectivePendingInv ? diffInventory(inventory, effectivePendingInv) : null

  const ownAll = () => {
    update((inv) => bulkSetOwned(inv, visibleSlugs, true))
    toast.success(t('inventory.toast.ownedAll', { count: Math.max(0, count - ownedVisible) }))
  }

  const ownAllFourStars = () => {
    update((inv) => bulkSetOwned(inv, FOUR_STAR_SLUGS, true))
    toast.success(t('inventory.toast.ownedFourStars', { count: missingFourStars }))
  }

  const unownAll = () => {
    if (!window.confirm(t('inventory.confirm.unownAll', { count: ownedVisible }))) return
    update((inv) => bulkSetOwned(inv, visibleSlugs, false))
    toast.info(t('inventory.toast.unownedAll', { count: ownedVisible }))
  }

  const applyLevel = () => {
    update((inv) => bulkSetLevel(inv, visibleSlugs, level))
    setLevelOpen(false)
    toast.success(t('inventory.toast.setLevel', { level, count: ownedVisible }))
  }

  const onExport = () => {
    const blob = new Blob([exportInventory(inventory)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `inventory-${username}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    const result = parseInventory(await file.text(), KNOWN_SLUGS)
    if (fileRef.current) fileRef.current.value = ''
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    const existingGender = getInventoryTravelerGender(inventory)
    const defaultGender: TravelerGenderSlug =
      existingGender ??
      (result.travelerImport?.source === 'girl' ? 'traveler-girl' : 'traveler-boy')
    setPending({
      baseInv: result.inventory,
      travelerGender: defaultGender,
      travelerImport: result.travelerImport,
      unknown: result.unknownSlugs,
      normalizedLevels: result.normalizedLevels,
    })
  }

  const confirmImport = () => {
    if (!effectivePendingInv) return
    replace({ ...effectivePendingInv, updatedAt: new Date().toISOString() })
    setPending(null)
    toast.success(t('inventory.toast.imported'))
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented label={t('inventory.modeAria')} size="sm" value={mode} options={modeOptions} onChange={onModeChange} />
      <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
      <Button size="sm" onClick={ownAllFourStars} disabled={missingFourStars === 0}>
        {t('inventory.ownAllFourStars')}
      </Button>
      <Button size="sm" onClick={ownAll} disabled={ownedVisible === count}>
        {t('inventory.ownAll', { count })}
      </Button>
      <Button size="sm" onClick={unownAll} disabled={ownedVisible === 0}>
        {t('inventory.unownAll')}
      </Button>
      <Button size="sm" onClick={() => setLevelOpen(true)} disabled={ownedVisible === 0}>
        {t('inventory.setLevelBtn')}
      </Button>
      <div className="ml-auto flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          className="border-gold/45 text-gold-strong hover:border-gold"
          onClick={() => setGuideOpen(true)}
        >
          {t('inventory.importGuideBtn')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>
          {t('inventory.importJsonBtn')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onExport}>
          {t('inventory.exportJsonBtn')}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label={t('inventory.importFileAria')}
          onChange={(e) => onFile(e.target.files?.[0])}
        />
      </div>

      <Dialog
        open={levelOpen}
        onOpenChange={setLevelOpen}
        title={t('inventory.levelDialogTitle')}
        description={t('inventory.levelDialogDesc', { count: ownedVisible })}
        footer={
          <>
            <Button variant="ghost" onClick={() => setLevelOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" onClick={applyLevel}>
              {t('inventory.applyBtn')}
            </Button>
          </>
        }
      >
        <Segmented
          label={t('inventory.editorLevel')}
          value={level}
          options={LEVELS.map((n) => ({ value: n, label: `Lv ${n}` }))}
          onChange={setLevelValue}
          className="flex w-full"
        />
      </Dialog>

      <Dialog
        open={!!pending}
        onOpenChange={(o) => !o && setPending(null)}
        title={t('inventory.importDialogTitle')}
        description={t('inventory.importDialogDesc')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" onClick={confirmImport}>
              {t('inventory.overwriteBtn')}
            </Button>
          </>
        }
      >
        {pending && effectivePendingInv && effectiveDiff && (
          <div className="space-y-3 text-sm">
            <ul className="space-y-1.5">
              <li>
                {t('inventory.importTotalChars')}{' '}
                <strong>{Object.keys(effectivePendingInv.characters).length}</strong>
              </li>
              <li className="text-success">{t('inventory.importAdded', { count: effectiveDiff.added })}</li>
              <li className="text-gold">{t('inventory.importChanged', { count: effectiveDiff.changed })}</li>
              <li className="text-danger">{t('inventory.importRemoved', { count: effectiveDiff.removed })}</li>
              {pending.unknown.length > 0 && (
                <li className="text-muted">
                  {t('inventory.importUnknown', { count: pending.unknown.length })}
                </li>
              )}
              {pending.normalizedLevels > 0 && (
                <li className="text-muted">
                  {t('inventory.importNormalizedLevels', { count: pending.normalizedLevels })}
                </li>
              )}
            </ul>

            {pending.travelerImport && (
              <div className="rounded-lg border border-gold/35 bg-gold/5 p-3">
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-gold-strong">
                    {t('traveler.name')} (C{pending.travelerImport.constellation} · Lv{pending.travelerImport.level})
                  </span>
                  <span className="text-muted">{t('inventory.importTravelerLimit')}</span>
                </div>
                <Segmented
                  label={t('inventory.importTravelerAria')}
                  size="sm"
                  value={pending.travelerGender}
                  options={travelerGenderOptions}
                  onChange={(gender) =>
                    setPending((cur) => (cur ? { ...cur, travelerGender: gender } : null))
                  }
                  className="flex w-full"
                />
              </div>
            )}
          </div>
        )}
      </Dialog>

      <ImportGuideDialog
        open={guideOpen}
        onOpenChange={setGuideOpen}
        onOpenImport={() => fileRef.current?.click()}
      />
    </div>
  )
}
