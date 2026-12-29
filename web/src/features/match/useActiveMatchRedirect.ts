import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { toast } from '@/components/ui/toast'
import { useAuthStore } from '@/features/auth/authStore'
import { useT } from '@/i18n'
import { matchService, type ActiveMatchInfo } from '@/services'

export const ACTIVE_MATCH_EVENT = 'gbp:active-match'

export function dispatchActiveMatchEvent(activeMatch: ActiveMatchInfo | null): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<ActiveMatchInfo | null>(ACTIVE_MATCH_EVENT, { detail: activeMatch }))
}

function isOnMatchPath(pathname: string, code: string): boolean {
  return pathname.toUpperCase() === `/MATCH/${code.toUpperCase()}`
}

export function useActiveMatchRedirect(): ActiveMatchInfo | null {
  const { t } = useT()
  const user = useAuthStore((s) => s.user)
  const location = useLocation()
  const navigate = useNavigate()
  const [connectedMatchBanner, setConnectedMatchBanner] = useState<ActiveMatchInfo | null>(null)
  const pathnameRef = useRef(location.pathname)
  const lastRedirectRef = useRef<{ code: string; at: number } | null>(null)

  useEffect(() => {
    pathnameRef.current = location.pathname
  }, [location.pathname])

  const userId = user && !user.isGuest ? user.id : null

  useEffect(() => {
    if (!userId || import.meta.env.VITE_API_MODE === 'mock') {
      return
    }

    let disposed = false

    const handleActiveMatch = (active: ActiveMatchInfo | null) => {
      if (disposed) return
      if (!active) {
        setConnectedMatchBanner(null)
        return
      }
      if (isOnMatchPath(pathnameRef.current, active.code)) {
        setConnectedMatchBanner(null)
        return
      }
      if (!active.isConnected) {
        setConnectedMatchBanner(null)
        const now = Date.now()
        const last = lastRedirectRef.current
        const alreadyRecentlyRedirected =
          last !== null && last.code.toUpperCase() === active.code.toUpperCase() && now - last.at < 2000
        if (!alreadyRecentlyRedirected) {
          lastRedirectRef.current = { code: active.code, at: now }
          toast.info(t('match.reconnect.redirecting', { code: active.code }))
          navigate(`/match/${active.code}`, { replace: true })
        }
        return
      }
      setConnectedMatchBanner(active)
    }

    const check = async () => {
      if (disposed) return
      try {
        const active = await matchService.getActiveMatch()
        handleActiveMatch(active)
      } catch {
        // Ignore transient network errors; reconnect/online handlers will retry.
      }
    }

    const onVisibilityOrOnline = () => {
      if (document.visibilityState === 'hidden') return
      void check()
    }

    const onActiveMatchEvent = (ev: Event) => {
      const customEv = ev as CustomEvent<ActiveMatchInfo | null>
      handleActiveMatch(customEv.detail ?? null)
    }

    void check()
    window.addEventListener('online', onVisibilityOrOnline)
    document.addEventListener('visibilitychange', onVisibilityOrOnline)
    window.addEventListener(ACTIVE_MATCH_EVENT, onActiveMatchEvent)

    return () => {
      disposed = true
      window.removeEventListener('online', onVisibilityOrOnline)
      document.removeEventListener('visibilitychange', onVisibilityOrOnline)
      window.removeEventListener(ACTIVE_MATCH_EVENT, onActiveMatchEvent)
    }
  }, [userId, navigate, t])

  if (!userId || !connectedMatchBanner) return null
  if (isOnMatchPath(location.pathname, connectedMatchBanner.code)) return null
  return connectedMatchBanner
}
