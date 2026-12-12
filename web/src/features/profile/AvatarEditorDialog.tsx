import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ElementIcon } from '@/components/ui/ElementIcon'
import { Segmented } from '@/components/ui/Segmented'
import { toast } from '@/components/ui/toast'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { ELEMENTS, type Element } from '@/domain/character'
import { CHARACTERS } from '@/domain/characters'
import { errorMessage, useAuthStore } from '@/features/auth/authStore'
import { getCharacterName, getElementLabel, matchesCharacterQuery, useT } from '@/i18n'
import { cn } from '@/lib/cn'

interface AvatarEditorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

type EditorTab = 'characters' | 'upload'

const CROP_VIEW_SIZE = 208
const EXPORT_SIZE = 256
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

interface LoadedImageInfo {
  src: string
  width: number
  height: number
}

function extractCurrentCharSlug(avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl) return null
  const m = /^\/characters\/([a-z0-9-]+)\.png$/i.exec(avatarUrl)
  return m ? m[1] : null
}

function clampOffset(
  offset: { x: number; y: number },
  img: LoadedImageInfo | null,
  zoom: number,
): { x: number; y: number } {
  if (!img) return { x: 0, y: 0 }
  const baseScale = Math.max(CROP_VIEW_SIZE / img.width, CROP_VIEW_SIZE / img.height)
  const drawW = img.width * baseScale * zoom
  const drawH = img.height * baseScale * zoom
  const maxX = Math.max(0, (drawW - CROP_VIEW_SIZE) / 2)
  const maxY = Math.max(0, (drawH - CROP_VIEW_SIZE) / 2)
  return {
    x: Math.min(maxX, Math.max(-maxX, offset.x)),
    y: Math.min(maxY, Math.max(-maxY, offset.y)),
  }
}

export function AvatarEditorDialog({ open, onOpenChange }: AvatarEditorDialogProps) {
  const { locale, t } = useT()
  const user = useAuthStore((s) => s.user)
  const updateProfile = useAuthStore((s) => s.updateProfile)

  const initialCharSlug = extractCurrentCharSlug(user?.avatarUrl)
  const [tab, setTab] = useState<EditorTab>('characters')
  const [query, setQuery] = useState('')
  const [elementFilter, setElementFilter] = useState<Element | 'all'>('all')
  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialCharSlug)

  const [uploadedImg, setUploadedImg] = useState<LoadedImageInfo | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [saving, setSaving] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  )

  useEffect(() => {
    return () => {
      if (uploadedImg?.src.startsWith('blob:')) {
        URL.revokeObjectURL(uploadedImg.src)
      }
    }
  }, [uploadedImg])

  const filteredCharacters = useMemo(() => {
    return CHARACTERS.filter((c) => {
      if (elementFilter !== 'all' && c.element !== elementFilter) return false
      if (query.trim() && !matchesCharacterQuery(c, query)) return false
      return true
    })
  }, [elementFilter, query])

  if (!user || user.isGuest) return null

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setSelectedSlug(extractCurrentCharSlug(user.avatarUrl))
    }
    onOpenChange(nextOpen)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error(t('avatar.fileTooLarge'))
      return
    }
    const objUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      if (img.naturalWidth < 16 || img.naturalHeight < 16) {
        URL.revokeObjectURL(objUrl)
        toast.error(t('avatar.fileInvalid'))
        return
      }
      setUploadedImg((prev) => {
        if (prev?.src.startsWith('blob:')) URL.revokeObjectURL(prev.src)
        return { src: objUrl, width: img.naturalWidth, height: img.naturalHeight }
      })
      setZoom(1)
      setOffset({ x: 0, y: 0 })
    }
    img.onerror = () => {
      URL.revokeObjectURL(objUrl)
      toast.error(t('avatar.fileInvalid'))
    }
    img.src = objUrl
  }

  const handleZoomChange = (nextZoom: number) => {
    setZoom(nextZoom)
    setOffset((cur) => clampOffset(cur, uploadedImg, nextZoom))
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!uploadedImg) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !uploadedImg) return
    const dx = e.clientX - dragRef.current.startX
    const dy = e.clientY - dragRef.current.startY
    setOffset(
      clampOffset(
        { x: dragRef.current.origX + dx, y: dragRef.current.origY + dy },
        uploadedImg,
        zoom,
      ),
    )
  }

  const handlePointerUp = () => {
    dragRef.current = null
  }

  const renderCroppedDataUrl = async (info: LoadedImageInfo): Promise<string> => {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Image load failed'))
      el.src = info.src
    })

    const canvas = document.createElement('canvas')
    canvas.width = EXPORT_SIZE
    canvas.height = EXPORT_SIZE
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas not supported')

    const ratio = EXPORT_SIZE / CROP_VIEW_SIZE
    const baseScale = Math.max(CROP_VIEW_SIZE / info.width, CROP_VIEW_SIZE / info.height)
    const drawW = info.width * baseScale * zoom * ratio
    const drawH = info.height * baseScale * zoom * ratio
    const drawX = (EXPORT_SIZE - drawW) / 2 + offset.x * ratio
    const drawY = (EXPORT_SIZE - drawH) / 2 + offset.y * ratio

    ctx.clearRect(0, 0, EXPORT_SIZE, EXPORT_SIZE)
    ctx.drawImage(img, drawX, drawY, drawW, drawH)

    const webp = canvas.toDataURL('image/webp', 0.85)
    if (webp.startsWith('data:image/webp')) return webp
    return canvas.toDataURL('image/jpeg', 0.86)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      let avatarPayload: string | null = null
      if (tab === 'characters') {
        if (!selectedSlug) {
          onOpenChange(false)
          return
        }
        avatarPayload = `char:${selectedSlug}`
      } else {
        if (!uploadedImg) {
          onOpenChange(false)
          return
        }
        avatarPayload = await renderCroppedDataUrl(uploadedImg)
      }
      await updateProfile({ avatar: avatarPayload })
      toast.success(t('avatar.saveSuccess'))
      onOpenChange(false)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleResetDefault = async () => {
    setSaving(true)
    try {
      await updateProfile({ avatar: null })
      setSelectedSlug(null)
      toast.success(t('avatar.saveSuccess'))
      onOpenChange(false)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const previewUrl =
    tab === 'characters'
      ? selectedSlug
        ? `/characters/${selectedSlug}.png`
        : user.avatarUrl
      : user.avatarUrl

  const baseScale = uploadedImg
    ? Math.max(CROP_VIEW_SIZE / uploadedImg.width, CROP_VIEW_SIZE / uploadedImg.height)
    : 1

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title={t('avatar.dialogTitle')}
      description={t('avatar.dialogDesc')}
      className="max-w-xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={saving || !user.avatarUrl}
            onClick={handleResetDefault}
          >
            {t('avatar.resetDefault')}
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={saving}
              disabled={
                (tab === 'characters' && !selectedSlug) || (tab === 'upload' && !uploadedImg)
              }
              onClick={handleSave}
            >
              {t('common.save')}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented<EditorTab>
            label={t('avatar.dialogTitle')}
            value={tab}
            onChange={setTab}
            options={[
              { value: 'characters', label: t('avatar.tabCharacters') },
              { value: 'upload', label: t('avatar.tabUpload') },
            ]}
          />
          {tab === 'characters' && (
            <div className="flex items-center gap-2">
              <UserAvatar displayName={user.displayName} avatarUrl={previewUrl} size="lg" />
            </div>
          )}
        </div>

        {tab === 'characters' ? (
          <div className="flex flex-col gap-3">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('avatar.searchPlaceholder')}
              aria-label={t('avatar.searchPlaceholder')}
              className="h-10 w-full rounded-lg border border-line bg-bg/60 px-3 text-sm text-text placeholder:text-muted/60 focus:border-gold focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setElementFilter('all')}
                className={cn(
                  'cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold transition',
                  elementFilter === 'all'
                    ? 'border-gold bg-gold/15 text-gold-strong'
                    : 'border-line bg-bg/50 text-muted hover:text-text',
                )}
              >
                {t('common.all')}
              </button>
              {ELEMENTS.map((el) => (
                <button
                  key={el}
                  type="button"
                  onClick={() => setElementFilter(el)}
                  title={getElementLabel(el, locale)}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition',
                    elementFilter === el
                      ? 'border-gold bg-gold/15 text-gold-strong'
                      : 'border-line bg-bg/50 text-muted hover:text-text',
                  )}
                >
                  <ElementIcon element={el} className="size-3.5" />
                </button>
              ))}
            </div>

            <div className="grid max-h-72 grid-cols-5 gap-2 overflow-y-auto rounded-xl border border-line bg-bg/40 p-2.5 sm:grid-cols-7">
              {filteredCharacters.map((c) => {
                const charName = getCharacterName(c, locale)
                const active = selectedSlug === c.slug
                return (
                  <button
                    key={c.slug}
                    type="button"
                    onClick={() => setSelectedSlug(c.slug)}
                    title={charName}
                    aria-label={charName}
                    aria-pressed={active}
                    className={cn(
                      'group relative aspect-square cursor-pointer overflow-hidden rounded-full border-2 transition',
                      active
                        ? 'border-gold-strong ring-2 ring-gold/50'
                        : 'border-line/70 hover:border-gold/60',
                    )}
                  >
                    <img
                      src={c.icon}
                      alt=""
                      loading="lazy"
                      className="size-full bg-panel-2 object-cover"
                    />
                    {active && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/35 text-sm font-extrabold text-gold-strong">
                        ✓
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 rounded-xl border border-line bg-bg/40 p-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              {t('avatar.selectFileBtn')}
            </Button>

            {uploadedImg && (
              <>
                <div
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{ width: CROP_VIEW_SIZE, height: CROP_VIEW_SIZE }}
                  className="relative cursor-grab touch-none overflow-hidden rounded-full border-2 border-gold bg-black select-none active:cursor-grabbing"
                >
                  <img
                    src={uploadedImg.src}
                    alt=""
                    draggable={false}
                    style={{
                      width: uploadedImg.width * baseScale * zoom,
                      height: uploadedImg.height * baseScale * zoom,
                      left: '50%',
                      top: '50%',
                      transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                    }}
                    className="pointer-events-none absolute max-w-none select-none"
                  />
                </div>

                <div className="flex w-full max-w-xs flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span>{t('avatar.zoomLabel')}</span>
                    <span className="font-mono text-text">{zoom.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={zoom}
                    onChange={(e) => handleZoomChange(Number(e.target.value))}
                    className="w-full accent-gold"
                  />
                  <p className="text-center text-xs text-muted">{t('avatar.dragHint')}</p>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  )
}
