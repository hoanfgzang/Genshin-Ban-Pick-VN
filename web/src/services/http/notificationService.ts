import type { NotificationItem, NotificationList, NotificationService } from '../types'
import { apiRequest, getAuthToken } from './apiClient'

export const httpNotificationService: NotificationService = {
  async listMyNotifications() {
    return apiRequest<NotificationList>('/api/me/notifications', { cache: 'no-store' })
  },

  async sendMatchInvite(code, targetUid) {
    return apiRequest<NotificationItem>(
      `/api/matches/${encodeURIComponent(code.trim().toUpperCase())}/invites`,
      {
        method: 'POST',
        body: JSON.stringify({ targetUid: targetUid.trim() }),
      },
    )
  },

  async respondInvite(notificationId, action) {
    return apiRequest<NotificationItem>(
      `/api/me/notifications/${encodeURIComponent(notificationId)}/respond`,
      {
        method: 'POST',
        body: JSON.stringify({ action }),
      },
    )
  },

  async markAllRead() {
    await apiRequest<{ ok: boolean }>('/api/me/notifications/read-all', {
      method: 'POST',
    })
  },

  getWebSocketUrl() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const token = getAuthToken()
    const qs = token ? `?token=${encodeURIComponent(token)}` : ''
    return `${proto}//${window.location.host}/ws/notifications${qs}`
  },
}
