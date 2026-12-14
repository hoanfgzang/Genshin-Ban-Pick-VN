import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonStyles'
import { Dialog } from '@/components/ui/Dialog'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { BRAND } from '@/config/brand'
import { useAuthStore } from '@/features/auth/authStore'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { announcementService, type AnnouncementItem } from '@/services'

export function HomePage() {
  const { locale, t } = useT()
  const user = useAuthStore((s) => s.user)
  const isSuperAdmin = Boolean(user?.isSuperAdmin)

  const [items, setItems] = useState<AnnouncementItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [editorOpen, setEditorOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<AnnouncementItem | null>(null)
  const [title, setTitle] = useState('')
  const [versionTag, setVersionTag] = useState('')
  const [content, setContent] = useState('')
  const [isPinned, setIsPinned] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const loadAnnouncements = useCallback(async () => {
    try {
      const list = await announcementService.list()
      setItems(list)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('home.updates.loadError'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    let active = true
    announcementService
      .list()
      .then((list) => {
        if (!active) return
        setItems(list)
        setError(null)
      })
      .catch((err) => {
        if (!active) return
        setError(err instanceof Error ? err.message : t('home.updates.loadError'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [t])

  const openCreate = () => {
    setEditingItem(null)
    setTitle('')
    setVersionTag('')
    setContent('')
    setIsPinned(false)
    setFormError(null)
    setEditorOpen(true)
  }

  const openEdit = (item: AnnouncementItem) => {
    setEditingItem(item)
    setTitle(item.title)
    setVersionTag(item.versionTag ?? '')
    setContent(item.content)
    setIsPinned(item.isPinned)
    setFormError(null)
    setEditorOpen(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !content.trim()) return
    setSubmitting(true)
    setFormError(null)
    try {
      const payload = {
        title: title.trim(),
        content: content.trim(),
        versionTag: versionTag.trim() || null,
        isPinned,
      }
      if (editingItem) {
        const updated = await announcementService.update(editingItem.id, payload)
        setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)))
      } else {
        const created = await announcementService.create(payload)
        setItems((prev) => [created, ...prev])
      }
      setEditorOpen(false)
      void loadAnnouncements()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('home.updates.saveError'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (item: AnnouncementItem) => {
    if (!window.confirm(t('home.updates.deleteConfirm', { title: item.title }))) return
    try {
      await announcementService.remove(item.id)
      setItems((prev) => prev.filter((it) => it.id !== item.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('home.updates.deleteError'))
    }
  }

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(locale === 'ko' ? 'ko-KR' : locale === 'en' ? 'en-US' : 'vi-VN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(iso))
    } catch {
      return iso
    }
  }

  return (
    <div className="flex flex-col gap-6 py-4">
      {/* Header nhanh: Thương hiệu · Hồ sơ người chơi · Ngôn ngữ */}
      <section className="panel border-gold/25 px-5 py-5 sm:px-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3.5">
            <img
              src={BRAND.logo}
              alt=""
              className="size-12 shrink-0 drop-shadow-[0_0_20px_rgba(211,188,142,0.35)]"
            />
            <div className="min-w-0">
              <h1 className="text-xl font-extrabold tracking-wide text-gold-strong sm:text-2xl">
                {BRAND.name}
              </h1>
              <p className="text-xs text-muted sm:text-sm">{t('brand.tagline')}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {user && !user.isGuest ? (
              <Link
                to="/profile"
                className="flex items-center gap-2 rounded-xl border border-gold/40 bg-panel-2/80 px-3 py-1.5 text-xs font-semibold text-text transition hover:border-gold hover:bg-panel-2"
              >
                <UserAvatar avatarUrl={user.avatarUrl} displayName={user.displayName} size="xs" />
                <span className="max-w-[140px] truncate">{user.displayName}</span>
                <span className="text-gold-strong">→</span>
              </Link>
            ) : (
              <Link to="/login" className={buttonClass('primary', 'sm')}>
                {t('home.loginUidCta')}
              </Link>
            )}

            <Link to="/players" className={buttonClass('secondary', 'sm')}>
              {t('home.quickLinks.players')}
            </Link>
            <Link to="/lobby" className={buttonClass('primary', 'sm')}>
              {t('home.createMatchCta')}
            </Link>

            <div className="flex items-center gap-1.5 rounded-xl border border-line bg-bg/60 px-2.5 py-1">
              <span className="text-[11px] font-medium text-muted">{t('home.languageLabel')}</span>
              <LanguageSwitcher />
            </div>
          </div>
        </div>
      </section>

      {/* Bảng tin cập nhật (Update Feed) */}
      <section className="flex flex-col gap-4" aria-label={t('home.updates.aria')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-gold-strong sm:text-xl">
              {t('home.updates.heading')}
            </h2>
            <p className="text-xs text-muted sm:text-sm">{t('home.updates.subtitle')}</p>
          </div>
          {isSuperAdmin && (
            <Button variant="primary" size="sm" onClick={openCreate}>
              + {t('home.updates.createButton')}
            </Button>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-danger/50 bg-danger/10 px-4 py-3 text-sm text-danger">
            {error}
          </div>
        )}

        {loading ? (
          <div className="panel p-6 text-center text-sm text-muted">{t('common.loading')}</div>
        ) : items.length === 0 ? (
          <div className="panel flex flex-col items-center gap-2 p-8 text-center">
            <p className="text-sm font-medium text-muted">{t('home.updates.empty')}</p>
            {isSuperAdmin && (
              <Button variant="secondary" size="sm" onClick={openCreate}>
                + {t('home.updates.createButton')}
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {items.map((item) => (
              <article
                key={item.id}
                className={cn(
                  'panel flex flex-col gap-2.5 p-4 sm:p-5',
                  item.isPinned && 'border-gold/50 bg-gold/5',
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.isPinned && (
                      <span className="rounded-full border border-gold/50 bg-gold/20 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-gold-strong">
                        {t('home.updates.pinned')}
                      </span>
                    )}
                    {item.versionTag && (
                      <span className="rounded-md bg-hydro/15 px-2 py-0.5 font-mono text-[11px] font-bold text-hydro">
                        {item.versionTag}
                      </span>
                    )}
                    <h3 className="text-base font-bold text-text sm:text-lg">{item.title}</h3>
                  </div>

                  {isSuperAdmin && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button variant="ghost" size="sm" onClick={() => openEdit(item)}>
                        {t('common.edit')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-danger hover:bg-danger/10"
                        onClick={() => void handleDelete(item)}
                      >
                        {t('common.delete')}
                      </Button>
                    </div>
                  )}
                </div>

                <div className="whitespace-pre-wrap text-sm leading-relaxed text-text/90">
                  {item.content}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/50 pt-2 text-[11px] text-muted">
                  <span>
                    {t('home.updates.byAuthor', { name: item.authorDisplayName })}
                  </span>
                  <span>·</span>
                  <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Dialog đăng / sửa bài update (chỉ Super Admin) */}
      <Dialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        title={editingItem ? t('home.updates.editTitle') : t('home.updates.createTitle')}
        className="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          {formError && (
            <div className="rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-xs text-danger">
              {formError}
            </div>
          )}

          <label className="flex flex-col gap-1 text-xs font-semibold text-text">
            {t('home.updates.fieldTitle')}
            <input
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('home.updates.fieldTitlePlaceholder')}
              className="h-9 rounded-lg border border-line bg-bg px-3 text-sm font-normal text-text focus:border-gold focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-text">
              {t('home.updates.fieldVersion')}
              <input
                type="text"
                maxLength={32}
                value={versionTag}
                onChange={(e) => setVersionTag(e.target.value)}
                placeholder="v1.5.0"
                className="h-9 rounded-lg border border-line bg-bg px-3 font-mono text-sm font-normal text-text focus:border-gold focus:outline-none"
              />
            </label>

            <label className="flex cursor-pointer items-center gap-2 self-end rounded-lg border border-line bg-bg/60 px-3 py-2 text-xs font-semibold text-text">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="size-4 accent-gold"
              />
              {t('home.updates.fieldPin')}
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs font-semibold text-text">
            {t('home.updates.fieldContent')}
            <textarea
              required
              minLength={2}
              maxLength={10000}
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t('home.updates.fieldContentPlaceholder')}
              className="rounded-lg border border-line bg-bg p-3 text-sm font-normal text-text focus:border-gold focus:outline-none"
            />
          </label>

          <div className="mt-1 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setEditorOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
