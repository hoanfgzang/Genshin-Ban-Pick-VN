import { create } from 'zustand'
import { notificationService, type NotificationItem } from '@/services'

interface NotificationState {
  items: NotificationItem[]
  unreadCount: number
  loaded: boolean
  activePopupInvite: NotificationItem | null
  load: () => Promise<void>
  pushIncoming: (item: NotificationItem, showPopup: boolean) => void
  applyUpdated: (item: NotificationItem) => void
  respond: (id: string, action: 'accept' | 'decline') => Promise<NotificationItem>
  markAllRead: () => Promise<void>
  applyAllReadLocal: () => void
  dismissPopup: () => void
  reset: () => void
}

function countUnread(items: NotificationItem[]): number {
  return items.filter((i) => !i.isRead).length
}

export const useNotificationStore = create<NotificationState>()((set, get) => ({
  items: [],
  unreadCount: 0,
  loaded: false,
  activePopupInvite: null,

  async load() {
    const data = await notificationService.listMyNotifications()
    set({
      items: data.items,
      unreadCount: data.unreadCount,
      loaded: true,
    })
  },

  pushIncoming(item, showPopup) {
    const existing = get().items.filter((i) => i.id !== item.id)
    const nextItems = [item, ...existing].slice(0, 30)
    set({
      items: nextItems,
      unreadCount: countUnread(nextItems),
      activePopupInvite: showPopup ? item : get().activePopupInvite,
    })
  },

  applyUpdated(item) {
    const nextItems = get().items.map((i) => (i.id === item.id ? item : i))
    const active = get().activePopupInvite
    set({
      items: nextItems,
      unreadCount: countUnread(nextItems),
      activePopupInvite: active?.id === item.id ? null : active,
    })
  },

  async respond(id, action) {
    const updated = await notificationService.respondInvite(id, action)
    get().applyUpdated(updated)
    return updated
  },

  async markAllRead() {
    await notificationService.markAllRead()
    get().applyAllReadLocal()
  },

  applyAllReadLocal() {
    const nextItems = get().items.map((i) => ({ ...i, isRead: true }))
    set({ items: nextItems, unreadCount: 0 })
  },

  dismissPopup() {
    set({ activePopupInvite: null })
  },

  reset() {
    set({
      items: [],
      unreadCount: 0,
      loaded: false,
      activePopupInvite: null,
    })
  },
}))
