import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Dialog } from '@/components/ui/Dialog'
import { Spinner } from '@/components/ui/Spinner'
import { toast } from '@/components/ui/toast'
import { errorMessage } from '@/features/auth/authStore'
import { formatDateTime, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { feedbackService, type FeedbackAdminItem, type FeedbackStatus } from '@/services'

const STATUS_BADGE: Record<FeedbackStatus, string> = {
  new: 'bg-gold/20 text-gold-strong border border-gold/40',
  read: 'bg-hydro/20 text-hydro border border-hydro/35',
  acknowledged: 'bg-success/15 text-success border border-success/35',
}

interface AdminFeedbackPanelProps {
  refreshSignal?: number
}

export function AdminFeedbackPanel({ refreshSignal = 0 }: AdminFeedbackPanelProps) {
  const { locale, t } = useT()
  const [items, setItems] = useState<FeedbackAdminItem[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<FeedbackStatus | 'all'>('all')
  const [reloadTick, setReloadTick] = useState(0)

  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<FeedbackAdminItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const statusLabel = (s: FeedbackStatus) => t(`feedback.status.${s}`)

  useEffect(() => {
    let mounted = true
    const timer = window.setTimeout(() => {
      void (async () => {
        setLoading(true)
        try {
          const list = await feedbackService.list({ q: query })
          if (mounted) setItems(list)
        } catch (err) {
          if (mounted) toast.error(errorMessage(err))
        } finally {
          if (mounted) setLoading(false)
        }
      })()
    }, 150)

    return () => {
      mounted = false
      window.clearTimeout(timer)
    }
  }, [query, reloadTick, refreshSignal])

  const handleStatusChange = async (item: FeedbackAdminItem, nextStatus: FeedbackStatus) => {
    if (item.status === nextStatus) return
    setUpdatingId(item.id)
    try {
      const updated = await feedbackService.updateStatus(item.id, nextStatus)
      setItems((prev) => prev.map((fb) => (fb.id === updated.id ? updated : fb)))
      toast.success(t('feedback.admin.updatedToast', { status: statusLabel(nextStatus) }))
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setUpdatingId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await feedbackService.remove(deleteTarget.id)
      setItems((prev) => prev.filter((fb) => fb.id !== deleteTarget.id))
      toast.success(t('feedback.admin.deletedToast'))
      setDeleteTarget(null)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  const newCount = items.filter((i) => i.status === 'new').length
  const readCount = items.filter((i) => i.status === 'read').length
  const ackCount = items.filter((i) => i.status === 'acknowledged').length

  const visibleItems =
    statusFilter === 'all' ? items : items.filter((i) => i.status === statusFilter)

  return (
    <div className="flex flex-col gap-4">
      <section className="panel flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('feedback.admin.searchPlaceholder')}
            className="h-10 min-w-60 flex-1 rounded-lg border border-line bg-bg/60 px-3 text-sm text-text focus:border-gold focus:outline-none"
          />
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setReloadTick((tick) => tick + 1)}
            disabled={loading}
          >
            {t('common.refresh')}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Chip active={statusFilter === 'all'} onClick={() => setStatusFilter('all')}>
            {t('common.all')} ({items.length})
          </Chip>
          <Chip active={statusFilter === 'new'} onClick={() => setStatusFilter('new')}>
            {statusLabel('new')} ({newCount})
          </Chip>
          <Chip active={statusFilter === 'read'} onClick={() => setStatusFilter('read')}>
            {statusLabel('read')} ({readCount})
          </Chip>
          <Chip
            active={statusFilter === 'acknowledged'}
            onClick={() => setStatusFilter('acknowledged')}
          >
            {statusLabel('acknowledged')} ({ackCount})
          </Chip>
        </div>
      </section>

      {loading && items.length === 0 ? (
        <section className="panel py-12 text-center text-sm text-muted">
          <div className="inline-flex items-center gap-2">
            <Spinner className="size-4" />
            <span>{t('feedback.admin.loading')}</span>
          </div>
        </section>
      ) : visibleItems.length === 0 ? (
        <section className="panel py-12 text-center text-sm text-muted">
          {items.length === 0 && !query.trim()
            ? t('feedback.admin.emptyNoData')
            : t('feedback.admin.emptyFiltered')}
        </section>
      ) : (
        <div className="flex flex-col gap-3">
          {visibleItems.map((item) => {
            const busy = updatingId === item.id
            return (
              <article
                key={item.id}
                className={cn(
                  'panel flex flex-col gap-3 p-4 sm:p-5',
                  item.status === 'new' && 'border-gold/45 bg-gold/[0.03]',
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold',
                          STATUS_BADGE[item.status],
                        )}
                      >
                        {statusLabel(item.status)}
                      </span>
                      <h3 className="text-base font-bold text-text">{item.title}</h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                      <span className="font-semibold text-text/90">{item.displayName}</span>
                      <span>·</span>
                      <span className="font-mono font-bold text-gold-strong">UID {item.uid}</span>
                      <span>·</span>
                      <span>{formatDateTime(item.createdAt, locale)}</span>
                    </div>
                  </div>
                </div>

                <p className="rounded-lg border border-line/70 bg-bg/50 p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-text/95">
                  {item.content}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.status !== 'read' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => handleStatusChange(item, 'read')}
                      >
                        {t('feedback.admin.markRead')}
                      </Button>
                    )}
                    {item.status !== 'acknowledged' && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={busy}
                        onClick={() => handleStatusChange(item, 'acknowledged')}
                      >
                        {t('feedback.admin.markAcknowledged')}
                      </Button>
                    )}
                    {item.status !== 'new' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => handleStatusChange(item, 'new')}
                      >
                        {t('feedback.admin.markNew')}
                      </Button>
                    )}
                  </div>

                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() => setDeleteTarget(item)}
                  >
                    {t('common.delete')}
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t('feedback.admin.deleteDialogTitle')}
        description={
          deleteTarget
            ? t('feedback.admin.deleteDialogDesc', {
                title: deleteTarget.title,
                name: deleteTarget.displayName,
                uid: deleteTarget.uid,
              })
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={deleting} onClick={handleConfirmDelete}>
              {t('feedback.admin.confirmDeleteBtn')}
            </Button>
          </>
        }
      >
        <p className="text-xs text-muted">{t('feedback.admin.deleteWarning')}</p>
      </Dialog>
    </div>
  )
}
