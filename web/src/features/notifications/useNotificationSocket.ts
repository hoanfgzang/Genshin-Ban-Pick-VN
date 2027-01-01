import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { toast } from '@/components/ui/toast'
import { mergeDynamicCharacters } from '@/domain/characters'
import type { Character } from '@/domain/character'
import { useAuthStore } from '@/features/auth/authStore'
import { dispatchActiveMatchEvent } from '@/features/match/useActiveMatchRedirect'
import { usePreferencesStore } from '@/features/settings/preferencesStore'
import { t } from '@/i18n'
import { playSoundCue } from '@/lib/sound'
import { notificationService, type ActiveMatchInfo, type NotificationItem } from '@/services'
import { apiRequest, getAuthToken } from '@/services/http/apiClient'
import { useNotificationStore } from './notificationStore'

function syncCatalogFromServer(): void {
  if (import.meta.env.VITE_API_MODE === 'mock') return
  void apiRequest<Character[]>('/api/characters', { cache: 'no-store' })
    .then((chars) => {
      if (Array.isArray(chars)) mergeDynamicCharacters(chars)
    })
    .catch(() => {
      // ignore background catalog sync failure
    })
}

interface WsNotificationMessage {
  type?: string
  activeMatch?: ActiveMatchInfo | null
  notification?: NotificationItem
  matchCode?: string | null
  status?: 'accepted' | 'declined'
  responder?: {
    uid?: string
    displayName?: string
  }
}

export function useNotificationSocket(): void {
  const user = useAuthStore((s) => s.user)
  const location = useLocation()
  const pathnameRef = useRef(location.pathname)

  useEffect(() => {
    pathnameRef.current = location.pathname
  }, [location.pathname])

  const load = useNotificationStore((s) => s.load)
  const pushIncoming = useNotificationStore((s) => s.pushIncoming)
  const applyUpdated = useNotificationStore((s) => s.applyUpdated)
  const applyAllReadLocal = useNotificationStore((s) => s.applyAllReadLocal)
  const reset = useNotificationStore((s) => s.reset)

  const userId = user && !user.isGuest ? user.id : null

  useEffect(() => {
    if (!userId || import.meta.env.VITE_API_MODE === 'mock') {
      reset()
      return
    }
    if (!getAuthToken() || typeof WebSocket === 'undefined') {
      return
    }

    let disposed = false
    let ws: WebSocket | null = null
    let reconnectTimer: number | null = null
    let pingTimer: number | null = null

    void load().catch(() => {
      // ignore initial notification load failure in background
    })
    syncCatalogFromServer()

    const cleanupSocket = () => {
      if (pingTimer !== null) {
        window.clearInterval(pingTimer)
        pingTimer = null
      }
      if (ws) {
        ws.onopen = null
        ws.onmessage = null
        ws.onclose = null
        ws.onerror = null
        try {
          ws.close()
        } catch {
          // ignore close error
        }
        ws = null
      }
    }

    const connect = () => {
      if (disposed || !getAuthToken()) return
      try {
        ws = new WebSocket(notificationService.getWebSocketUrl())
      } catch {
        return
      }

      ws.onopen = () => {
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ action: 'ping' }))
          }
        }, 25_000)
      }

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as WsNotificationMessage
          if (msg.type === 'notification:hello') {
            dispatchActiveMatchEvent(msg.activeMatch ?? null)
          } else if (msg.type === 'notification:new' && msg.notification) {
            if (msg.notification.kind === 'new_characters') {
              syncCatalogFromServer()
              pushIncoming(msg.notification, true)
            } else {
              const code = msg.notification.matchCode
              const alreadyInRoom = Boolean(
                code && pathnameRef.current.toUpperCase() === `/MATCH/${code.toUpperCase()}`,
              )
              const { invitePopupEnabled, soundEnabled } = usePreferencesStore.getState()
              if (soundEnabled && !alreadyInRoom) {
                playSoundCue('invite')
              }
              pushIncoming(msg.notification, invitePopupEnabled && !alreadyInRoom)
            }
          } else if (msg.type === 'notification:updated' && msg.notification) {
            applyUpdated(msg.notification)
          } else if (msg.type === 'notification:read_all') {
            applyAllReadLocal()
          } else if (msg.type === 'invite:responded' && msg.responder?.displayName) {
            const roomCode = msg.matchCode ?? ''
            if (msg.status === 'accepted') {
              toast.success(
                t('notifications.hostAcceptedToast', {
                  name: msg.responder.displayName,
                  code: roomCode,
                }),
              )
            } else if (msg.status === 'declined') {
              toast.info(
                t('notifications.hostDeclinedToast', {
                  name: msg.responder.displayName,
                  code: roomCode,
                }),
              )
            }
          }
        } catch {
          // ignore malformed ws message
        }
      }

      ws.onclose = (ev) => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer)
          pingTimer = null
        }
        if (disposed || ev.code === 4401) return
        reconnectTimer = window.setTimeout(connect, 2500)
      }
    }

    connect()

    return () => {
      disposed = true
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
      cleanupSocket()
    }
  }, [userId, load, pushIncoming, applyUpdated, applyAllReadLocal, reset])
}
