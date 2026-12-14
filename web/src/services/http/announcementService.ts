import type {
  AnnouncementItem,
  AnnouncementService,
  CreateAnnouncementInput,
  UpdateAnnouncementInput,
} from '../types'
import { apiRequest } from './apiClient'

export const httpAnnouncementService: AnnouncementService = {
  async list(): Promise<AnnouncementItem[]> {
    return apiRequest<AnnouncementItem[]>('/api/announcements')
  },

  async create(input: CreateAnnouncementInput): Promise<AnnouncementItem> {
    return apiRequest<AnnouncementItem>('/api/announcements', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  async update(id: string, input: UpdateAnnouncementInput): Promise<AnnouncementItem> {
    return apiRequest<AnnouncementItem>(`/api/announcements/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    })
  },

  async remove(id: string): Promise<void> {
    await apiRequest<void>(`/api/announcements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },
}
