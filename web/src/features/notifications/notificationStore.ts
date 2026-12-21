import { create } from 'zustand'
import { notificationService, type NotificationAction, type NotificationItem } from '@/services'

interface NotificationState {
  items: NotificationItem[]
  unreadCount: number
  loaded: boolean
  activePopupInvite: NotificationItem | null
  activeNewCharsNotice: NotificationItem | null
  load: () => Promise<void>
  pushIncoming: (item: NotificationItem, showPopup: boolean) => void
  applyUpdated: (item: NotificationItem) => void
  respond: (id: string, action: NotificationAction) => Promise<NotificationItem>
  markAllRead: () => Promise<void>
  applyAllReadLocal: () => void
  dismissPopup: () => void
  openNewCharsNotice: (item: NotificationItem) => void
  dismissNewCharsNotice: () => void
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
  activeNewCharsNotice: null,

  async load() {
    const data = await notificationService.listMyNotifications()
    const pendingNewChars =
      data.items.find((i) => i.kind === 'new_characters' && i.status === 'pending') ?? null
    set({
      items: data.items,
      unreadCount: data.unreadCount,
      loaded: true,
      activeNewCharsNotice: get().activeNewCharsNotice ?? pendingNewChars,
    })
  },

  pushIncoming(item, showPopup) {
    const existing = get().items.filter((i) => i.id !== item.id)
    const nextItems = [item, ...existing].slice(0, 30)
    if (item.kind === 'new_characters') {
      set({
        items: nextItems,
        unreadCount: countUnread(nextItems),
        activeNewCharsNotice: showPopup ? item : get().activeNewCharsNotice,
      })
      return
    }
    set({
      items: nextItems,
      unreadCount: countUnread(nextItems),
      activePopupInvite: showPopup ? item : get().activePopupInvite,
    })
  },

  applyUpdated(item) {
    const nextItems = get().items.map((i) => (i.id === item.id ? item : i))
    const activeInvite = get().activePopupInvite
    const activeNotice = get().activeNewCharsNotice
    set({
      items: nextItems,
      unreadCount: countUnread(nextItems),
      activePopupInvite: activeInvite?.id === item.id ? null : activeInvite,
      activeNewCharsNotice: activeNotice?.id === item.id ? null : activeNotice,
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

  openNewCharsNotice(item) {
    set({ activeNewCharsNotice: item })
  },

  dismissNewCharsNotice() {
    set({ activeNewCharsNotice: null })
  },

  reset() {
    set({
      items: [],
      unreadCount: 0,
      loaded: false,
      activePopupInvite: null,
      activeNewCharsNotice: null,
    })
  },
}))
