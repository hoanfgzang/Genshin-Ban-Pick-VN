import { describe, expect, it } from 'vitest'
import { feedbackSchema } from './schemas'

describe('features/feedback/schemas', () => {
  it('chấp nhận tiêu đề và nội dung hợp lệ (tự động trim khoảng trắng)', () => {
    const parsed = feedbackSchema.safeParse({
      title: '  Góp ý cải tiến giao diện  ',
      content: '  Nên bổ sung hiển thị tổng thời gian dự trữ còn lại rõ hơn.  ',
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.title).toBe('Góp ý cải tiến giao diện')
      expect(parsed.data.content).toBe(
        'Nên bổ sung hiển thị tổng thời gian dự trữ còn lại rõ hơn.',
      )
    }
  })

  it('từ chối tiêu đề quá ngắn/dài hoặc nội dung dưới 10 ký tự', () => {
    expect(
      feedbackSchema.safeParse({ title: 'ab', content: 'Nội dung đủ dài hơn 10 ký tự.' }).success,
    ).toBe(false)
    expect(
      feedbackSchema.safeParse({
        title: 'A'.repeat(121),
        content: 'Nội dung đủ dài hơn 10 ký tự.',
      }).success,
    ).toBe(false)
    expect(
      feedbackSchema.safeParse({ title: 'Tiêu đề ổn', content: 'Quá ngắn' }).success,
    ).toBe(false)
  })
})
