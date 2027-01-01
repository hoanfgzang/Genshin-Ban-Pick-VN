import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from '@/components/ui/toast'
import { formatErrorDisplay, translateError, translateNotice, type WsNoticePayload } from '@/i18n'
import {
  getServerNowMs,
  recordOneWayClockSample,
  recordRttClockSample,
  subscribeServerClock,
} from '@/lib/serverClock'
import { matchService, type MatchState, type TeamChatMessage } from '@/services'

interface WsMessage {
  type:
    | 'match:state'
    | 'match:error'
    | 'pong'
    | 'team_chat:history'
    | 'team_chat:message'
    | 'team_chat:cleared'
  state?: MatchState
  notice?: WsNoticePayload
  code?: string
  errorKey?: string
  params?: Record<string, unknown>
  message?: string | TeamChatMessage
  messages?: TeamChatMessage[]
  serverNow?: string
  serverEpoch?: string
  stateVersion?: number
  clientTime?: number | null
}

const TEAM_CHAT_MAX_MESSAGES = 100

const PING_INTERVAL_MS = 20_000
const PONG_TIMEOUT_MS = 8_000
const RESUME_PONG_TIMEOUT_MS = 5_000
const RECONNECT_DELAY_MS = 1_500

export function useMatchSocket(code: string | undefined) {
  const [state, setState] = useState<MatchState | null>(null)
  const [loading, setLoading] = useState(true)
  const [connected, setConnected] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [teamChatState, setTeamChatState] = useState<{
    code: string | undefined
    messages: TeamChatMessage[]
  }>({ code, messages: [] })
  const wsRef = useRef<WebSocket | null>(null)

  useEffect(() => {
    if (!code) return
    let active = true
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined
    let pingTimer: ReturnType<typeof setInterval> | undefined
    let pongTimer: ReturnType<typeof setTimeout> | undefined
    let resyncInFlight = false
    let lastApplied: { epoch: string | null; version: number } = { epoch: null, version: -1 }

    const clearPongTimer = () => {
      if (pongTimer !== undefined) {
        clearTimeout(pongTimer)
        pongTimer = undefined
      }
    }

    const sendPing = (ws: WebSocket, timeoutMs = PONG_TIMEOUT_MS) => {
      if (ws.readyState !== WebSocket.OPEN) return
      try {
        ws.send(JSON.stringify({ action: 'ping', clientTime: Date.now() }))
      } catch {
        ws.close()
        return
      }
      if (pongTimer === undefined) {
        pongTimer = setTimeout(() => {
          pongTimer = undefined
          if (active && wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
            ws.close()
          }
        }, timeoutMs)
      }
    }

    const resyncFromRest = async (targetEpoch: string, targetVersion: number) => {
      if (resyncInFlight || !active) return
      resyncInFlight = true
      try {
        const fresh = await matchService.get(code)
        if (!active) return
        if (lastApplied.epoch === targetEpoch && lastApplied.version >= targetVersion) {
          return
        }
        lastApplied = { epoch: targetEpoch, version: targetVersion }
        setState(fresh)
      } catch {
        // ignore transient network error; next pong or reconnect will recover
      } finally {
        resyncInFlight = false
      }
    }

    const connect = () => {
      if (!active) return
      clearTimeout(reconnectTimer)
      reconnectTimer = undefined

      const ws = new WebSocket(matchService.getWebSocketUrl(code))
      wsRef.current = ws

      ws.onopen = () => {
        if (!active || wsRef.current !== ws) return
        setConnected(true)
        clearPongTimer()
        clearInterval(pingTimer)
        sendPing(ws, PONG_TIMEOUT_MS)
        pingTimer = setInterval(() => {
          sendPing(ws, PONG_TIMEOUT_MS)
        }, PING_INTERVAL_MS)
      }

      ws.onmessage = (ev) => {
        if (!active || wsRef.current !== ws) return
        try {
          const msg = JSON.parse(String(ev.data)) as WsMessage
          const receivedAt = Date.now()
          const serverNowMs =
            typeof msg.serverNow === 'string' ? Date.parse(msg.serverNow) : Number.NaN

          if (msg.type === 'match:state' && msg.state) {
            const msgEpoch = typeof msg.serverEpoch === 'string' ? msg.serverEpoch : null
            const msgVersion =
              typeof msg.stateVersion === 'number' && Number.isFinite(msg.stateVersion)
                ? msg.stateVersion
                : null

            if (
              msgEpoch !== null &&
              msgVersion !== null &&
              lastApplied.epoch === msgEpoch &&
              msgVersion < lastApplied.version
            ) {
              return
            }

            if (msgEpoch !== null && msgVersion !== null) {
              lastApplied = { epoch: msgEpoch, version: msgVersion }
            }
            if (Number.isFinite(serverNowMs)) {
              recordOneWayClockSample(serverNowMs, receivedAt)
            }
            setState(msg.state)
            if (msg.state.status === 'finished') {
              setTeamChatState({ code, messages: [] })
            }
            if (msg.notice && (msg.notice.key || msg.notice.message)) {
              const noticeText = translateNotice(msg.notice)
              if (msg.notice.tone === 'success') toast.success(noticeText)
              else if (msg.notice.tone === 'error') toast.error(noticeText)
              else toast.info(noticeText)
            }
          } else if (msg.type === 'team_chat:history') {
            const incoming = Array.isArray(msg.messages) ? msg.messages : []
            setTeamChatState({ code, messages: incoming.slice(-TEAM_CHAT_MAX_MESSAGES) })
          } else if (
            msg.type === 'team_chat:message' &&
            msg.message &&
            typeof msg.message === 'object'
          ) {
            const chatMsg = msg.message
            setTeamChatState((prev) => {
              const base = prev.code === code ? prev.messages : []
              if (base.some((m) => m.id === chatMsg.id)) return prev
              const next = [...base, chatMsg]
              return {
                code,
                messages:
                  next.length > TEAM_CHAT_MAX_MESSAGES
                    ? next.slice(-TEAM_CHAT_MAX_MESSAGES)
                    : next,
              }
            })
          } else if (msg.type === 'team_chat:cleared') {
            setTeamChatState({ code, messages: [] })
          } else if (msg.type === 'pong') {
            clearPongTimer()
            if (Number.isFinite(serverNowMs)) {
              if (typeof msg.clientTime === 'number' && Number.isFinite(msg.clientTime)) {
                recordRttClockSample(serverNowMs, msg.clientTime, receivedAt)
              } else {
                recordOneWayClockSample(serverNowMs, receivedAt)
              }
            }
            const pongEpoch = typeof msg.serverEpoch === 'string' ? msg.serverEpoch : null
            const pongVersion =
              typeof msg.stateVersion === 'number' && Number.isFinite(msg.stateVersion)
                ? msg.stateVersion
                : null
            if (
              pongEpoch !== null &&
              pongVersion !== null &&
              ((lastApplied.epoch !== null && lastApplied.epoch !== pongEpoch) ||
                (lastApplied.epoch === pongEpoch && pongVersion > lastApplied.version))
            ) {
              void resyncFromRest(pongEpoch, pongVersion)
            }
          } else if (msg.type === 'match:error' && (msg.errorKey || msg.code || msg.message)) {
            const fallbackMsg = typeof msg.message === 'string' ? msg.message : undefined
            const translated = translateError(msg.errorKey ?? msg.code, msg.params, fallbackMsg)
            toast.error(formatErrorDisplay(msg.code ?? 'WS_ERROR', translated))
          }
        } catch {
          // ignore malformed frames
        }
      }

      ws.onclose = () => {
        if (!active || wsRef.current !== ws) return
        setConnected(false)
        clearInterval(pingTimer)
        clearPongTimer()
        reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS)
      }
    }

    const handleResume = () => {
      if (!active || document.visibilityState === 'hidden') return
      const ws = wsRef.current
      if (ws && ws.readyState === WebSocket.OPEN) {
        sendPing(ws, RESUME_PONG_TIMEOUT_MS)
      } else if (!ws || ws.readyState === WebSocket.CLOSED) {
        connect()
      }
    }

    const loadInitialAndConnect = async () => {
      try {
        const initial = await matchService.get(code)
        if (!active) return
        setState(initial)
        setNotFound(false)
      } catch {
        if (!active) return
        setNotFound(true)
        setLoading(false)
        return
      }
      setLoading(false)

      document.addEventListener('visibilitychange', handleResume)
      window.addEventListener('online', handleResume)
      connect()
    }

    void loadInitialAndConnect()

    return () => {
      active = false
      clearTimeout(reconnectTimer)
      clearInterval(pingTimer)
      clearPongTimer()
      document.removeEventListener('visibilitychange', handleResume)
      window.removeEventListener('online', handleResume)
      wsRef.current?.close()
      wsRef.current = null
    }
  }, [code])

  const sendAction = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      toast.error('Mất kết nối phòng đấu, đang kết nối lại…')
      return
    }
    ws.send(JSON.stringify(payload))
  }, [])

  const teamChatMessages = teamChatState.code === code ? teamChatState.messages : []
  return { state, loading, connected, notFound, sendAction, teamChatMessages }
}

function computeCountdownSeconds(deadlineIso: string): number {
  const raw = Math.ceil((new Date(deadlineIso).getTime() - getServerNowMs()) / 1000)
  return raw === 0 ? 0 : raw
}

export function useCountdownSeconds(deadlineIso: string | null): number | null {
  const [remaining, setRemaining] = useState<number | null>(() => {
    if (!deadlineIso) return null
    return computeCountdownSeconds(deadlineIso)
  })

  useEffect(() => {
    if (!deadlineIso) {
      const id = setTimeout(() => setRemaining(null), 0)
      return () => clearTimeout(id)
    }
    const update = () => {
      setRemaining(computeCountdownSeconds(deadlineIso))
    }
    const handleVisibility = () => {
      if (document.visibilityState !== 'hidden') {
        update()
      }
    }
    const initTimer = setTimeout(update, 0)
    const interval = setInterval(update, 250)
    const unsubscribeClock = subscribeServerClock(update)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      clearTimeout(initTimer)
      clearInterval(interval)
      unsubscribeClock()
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [deadlineIso])

  return remaining
}
