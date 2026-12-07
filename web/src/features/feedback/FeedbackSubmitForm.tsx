import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useId, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { toast } from '@/components/ui/toast'
import { errorMessage } from '@/features/auth/authStore'
import { formatTime, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { feedbackService, ServiceError } from '@/services'
import {
  createFeedbackSchema,
  FEEDBACK_CONTENT_MAX,
  FEEDBACK_COOLDOWN_SECONDS,
  FEEDBACK_TITLE_MAX,
  type FeedbackFormValues,
} from './schemas'

interface FeedbackSubmitFormProps {
  onSubmitted?: () => void
}

export function FeedbackSubmitForm({ onSubmitted }: FeedbackSubmitFormProps) {
  const { locale, t } = useT()
  const contentId = useId()
  const [formError, setFormError] = useState<string | null>(null)
  const [submittedAt, setSubmittedAt] = useState<string | null>(null)
  const [cooldownLeft, setCooldownLeft] = useState(0)
  const [contentLength, setContentLength] = useState(0)

  const schema = createFeedbackSchema(t)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FeedbackFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { title: '', content: '' },
  })

  useEffect(() => {
    if (cooldownLeft <= 0) return
    const timer = window.setTimeout(() => {
      setCooldownLeft((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [cooldownLeft])

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      const res = await feedbackService.submit(values)
      reset({ title: '', content: '' })
      setContentLength(0)
      setSubmittedAt(res.createdAt)
      setCooldownLeft(FEEDBACK_COOLDOWN_SECONDS)
      toast.success(t('feedback.form.submitToast'))
      onSubmitted?.()
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'FEEDBACK_COOLDOWN') {
        const paramSeconds = err.params?.seconds
        if (typeof paramSeconds === 'number' && Number.isFinite(paramSeconds)) {
          setCooldownLeft(Math.max(1, paramSeconds))
        } else {
          const match = err.message.match(/(\d+)\s*giây/)
          if (match) {
            setCooldownLeft(Math.max(1, Number(match[1])))
          }
        }
      }
      setFormError(errorMessage(err))
    }
  })

  const contentDescribedBy = errors.content ? `${contentId}-err` : `${contentId}-hint`

  return (
    <section className="panel border-gold/30 p-5 sm:p-6">
      <div className="mb-5 flex flex-col gap-1.5">
        <h2 className="text-lg font-bold text-text">{t('feedback.form.title')}</h2>
        <p className="text-sm text-muted">
          {t('feedback.form.descPrefix')}{' '}
          <strong className="text-text">{t('feedback.form.descStrong')}</strong>.
        </p>
      </div>

      {submittedAt && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-sm text-success"
        >
          {t('feedback.form.successPrefix')}{' '}
          <strong>{formatTime(submittedAt, locale)}</strong>. {t('feedback.form.successSuffix')}
        </div>
      )}

      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-sm text-danger"
          >
            {formError}
          </div>
        )}

        <Input
          label={t('feedback.form.shortTitleLabel')}
          placeholder={t('feedback.form.shortTitlePlaceholder')}
          maxLength={FEEDBACK_TITLE_MAX}
          error={errors.title?.message}
          hint={t('feedback.form.shortTitleHint')}
          {...register('title')}
        />

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={contentId} className="text-sm font-medium text-text/90">
              {t('feedback.form.contentLabel')}
            </label>
            <span
              className={cn(
                'font-mono text-xs',
                contentLength > FEEDBACK_CONTENT_MAX ? 'text-danger' : 'text-muted',
              )}
            >
              {contentLength} / {FEEDBACK_CONTENT_MAX}
            </span>
          </div>
          <textarea
            id={contentId}
            rows={6}
            maxLength={FEEDBACK_CONTENT_MAX}
            placeholder={t('feedback.form.contentPlaceholder')}
            aria-invalid={!!errors.content || undefined}
            aria-describedby={contentDescribedBy}
            className={cn(
              'w-full rounded-lg border bg-bg/60 p-3 text-sm text-text placeholder:text-muted/60 transition',
              'focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/25',
              errors.content ? 'border-danger/70' : 'border-line',
            )}
            {...register('content', {
              onChange: (e) => setContentLength(String(e.target.value).length),
            })}
          />
          {errors.content ? (
            <p id={`${contentId}-err`} className="text-xs text-danger" role="alert">
              {errors.content.message}
            </p>
          ) : (
            <p id={`${contentId}-hint`} className="text-xs text-muted">
              {t('feedback.form.contentHint')}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <Button
            type="submit"
            variant="primary"
            loading={isSubmitting}
            disabled={cooldownLeft > 0}
          >
            {cooldownLeft > 0
              ? t('feedback.form.cooldownBtn', { seconds: cooldownLeft })
              : t('feedback.form.submitBtn')}
          </Button>
        </div>
      </form>
    </section>
  )
}
