import { z } from 'zod'
import { t as defaultT, type TranslateFn } from '@/i18n'

export const FEEDBACK_TITLE_MIN = 3
export const FEEDBACK_TITLE_MAX = 120
export const FEEDBACK_CONTENT_MIN = 10
export const FEEDBACK_CONTENT_MAX = 2000
export const FEEDBACK_COOLDOWN_SECONDS = 60

export function createFeedbackSchema(translate: TranslateFn = defaultT) {
  return z.object({
    title: z
      .string()
      .trim()
      .min(FEEDBACK_TITLE_MIN, translate('feedback.val.titleRange'))
      .max(FEEDBACK_TITLE_MAX, translate('feedback.val.titleRange')),
    content: z
      .string()
      .trim()
      .min(FEEDBACK_CONTENT_MIN, translate('feedback.val.contentRange'))
      .max(FEEDBACK_CONTENT_MAX, translate('feedback.val.contentRange')),
  })
}

export const feedbackSchema = createFeedbackSchema()
export type FeedbackFormValues = z.infer<typeof feedbackSchema>
