import type { PublicUserCard, PublicUserProfile, UserService } from '../types'
import { apiRequest } from './apiClient'

export const httpUserService: UserService = {
  async search(q = '', limit = 24) {
    const params = new URLSearchParams()
    if (q.trim()) params.set('q', q.trim())
    params.set('limit', String(limit))
    return apiRequest<PublicUserCard[]>(`/api/users?${params.toString()}`)
  },

  async getPublicProfile(uid) {
    return apiRequest<PublicUserProfile>(`/api/users/${encodeURIComponent(uid.trim())}`)
  },
}
