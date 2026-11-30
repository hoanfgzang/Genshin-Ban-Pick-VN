import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useId, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { toast } from '@/components/ui/toast'
import { errorMessage } from '@/features/auth/authStore'
import { cn } from '@/lib/cn'
import { feedbackService, ServiceError } from '@/services'
import {
  FEEDBACK_CONTENT_MAX,
  FEEDBACK_COOLDOWN_SECONDS,
  FEEDBACK_TITLE_MAX,
  feedbackSchema,
  type FeedbackFormValues,
} from './schemas'

interface FeedbackSubmitFormProps {
  onSubmitted?: () => void
}

export function FeedbackSubmitForm({ onSubmitted }: FeedbackSubmitFormProps) {
  const contentId = useId()
  const [formError, setFormError] = useState<string | null>(null)
  const [submittedAt, setSubmittedAt] = useState<string | null>(null)
  const [cooldownLeft, setCooldownLeft] = useState(0)
  const [contentLength, setContentLength] = useState(0)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FeedbackFormValues>({
    resolver: zodResolver(feedbackSchema),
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
      toast.success('Đã gửi đóng góp thành công! Cảm ơn bạn đã góp ý cho hệ thống.')
      onSubmitted?.()
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'FEEDBACK_COOLDOWN') {
        const match = err.message.match(/(\d+)\s*giây/)
        if (match) {
          setCooldownLeft(Math.max(1, Number(match[1])))
        }
      }
      setFormError(errorMessage(err))
    }
  })

  const contentDescribedBy = errors.content ? `${contentId}-err` : `${contentId}-hint`

  return (
    <section className="panel border-gold/30 p-5 sm:p-6">
      <div className="mb-5 flex flex-col gap-1.5">
        <h2 className="text-lg font-bold text-text">Gửi đóng góp & gợi ý cải tiến</h2>
        <p className="text-sm text-muted">
          Chia sẻ ý tưởng tính năng, đề xuất cân bằng luật thi đấu hoặc báo lỗi bạn gặp phải. Mọi nội dung gửi lên máy chủ đều được bảo mật và <strong className="text-text">chỉ Chủ hệ thống mới xem được</strong>.
        </p>
      </div>

      {submittedAt && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-sm text-success"
        >
          Máy chủ đã ghi nhận góp ý của bạn lúc{' '}
          <strong>{new Date(submittedAt).toLocaleTimeString('vi-VN')}</strong>. Chủ hệ thống sẽ xem xét trong thời gian sớm nhất.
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
          label="Tiêu đề ngắn"
          placeholder="Ví dụ: Đề xuất thêm bộ lọc lịch sử trận đấu BO3…"
          maxLength={FEEDBACK_TITLE_MAX}
          error={errors.title?.message}
          hint="Tối thiểu 3 ký tự, tối đa 120 ký tự."
          {...register('title')}
        />

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={contentId} className="text-sm font-medium text-text/90">
              Nội dung chi tiết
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
            placeholder="Mô tả chi tiết đề xuất cải tiến, trải nghiệm thực tế hoặc các bước tái hiện lỗi (nếu có)…"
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
              Tối thiểu 10 ký tự. Mỗi tài khoản có thời gian chờ 60 giây giữa hai lần gửi để tránh spam.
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
            {cooldownLeft > 0 ? `Vui lòng đợi ${cooldownLeft}s để gửi tiếp` : 'Gửi góp ý'}
          </Button>
        </div>
      </form>
    </section>
  )
}
