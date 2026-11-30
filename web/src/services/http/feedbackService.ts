import type {
  CreateFeedbackInput,
  FeedbackAdminItem,
  FeedbackService,
  FeedbackStatus,
  FeedbackSubmitted,
} from '../types'
import { apiRequest } from './apiClient'

export const httpFeedbackService: FeedbackService = {
  async submit(input: CreateFeedbackInput) {
    return apiRequest<FeedbackSubmitted>('/api/feedbacks', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  async list(params = {}) {
    const qs = new URLSearchParams()
    if (params.q?.trim()) qs.set('q', params.q.trim())
    if (params.status && params.status !== 'all') qs.set('status', params.status)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return apiRequest<FeedbackAdminItem[]>(`/api/feedbacks${suffix}`)
  },

  async updateStatus(id: string, status: FeedbackStatus) {
    return apiRequest<FeedbackAdminItem>(`/api/feedbacks/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    })
  },

  async remove(id: string) {
    await apiRequest<{ ok: boolean }>(`/api/feedbacks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },
}
