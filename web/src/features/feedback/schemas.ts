import { z } from 'zod'

export const FEEDBACK_TITLE_MIN = 3
export const FEEDBACK_TITLE_MAX = 120
export const FEEDBACK_CONTENT_MIN = 10
export const FEEDBACK_CONTENT_MAX = 2000
export const FEEDBACK_COOLDOWN_SECONDS = 60

export const feedbackSchema = z.object({
  title: z
    .string()
    .trim()
    .min(FEEDBACK_TITLE_MIN, 'Tiêu đề góp ý cần từ 3 đến 120 ký tự.')
    .max(FEEDBACK_TITLE_MAX, 'Tiêu đề góp ý cần từ 3 đến 120 ký tự.'),
  content: z
    .string()
    .trim()
    .min(FEEDBACK_CONTENT_MIN, 'Nội dung góp ý cần từ 10 đến 2000 ký tự.')
    .max(FEEDBACK_CONTENT_MAX, 'Nội dung góp ý cần từ 10 đến 2000 ký tự.'),
})

export type FeedbackFormValues = z.infer<typeof feedbackSchema>
