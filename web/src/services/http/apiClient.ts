import { t } from '@/i18n'
import { recordRttClockSample } from '@/lib/serverClock'
import { readJSON, removeKey, writeJSON } from '@/lib/storage'
import { ServiceError } from '../types'

const TOKEN_KEY = 'auth_token'
const GUEST_KEY = 'guest_session'

export function getAuthToken(): string | null {
  return (
    readJSON<string | null>(TOKEN_KEY, null, 'session') ??
    readJSON<string | null>(TOKEN_KEY, null, 'local')
  )
}

export function setAuthToken(token: string, remember: boolean): void {
  removeKey(TOKEN_KEY, 'local')
  removeKey(TOKEN_KEY, 'session')
  writeJSON(TOKEN_KEY, token, remember ? 'local' : 'session')
}

export function clearAuthToken(): void {
  removeKey(TOKEN_KEY, 'local')
  removeKey(TOKEN_KEY, 'session')
}

export function isGuestSession(): boolean {
  return readJSON<boolean>(GUEST_KEY, false, 'local')
}

export function setGuestSession(active: boolean): void {
  if (active) {
    writeJSON(GUEST_KEY, true, 'local')
  } else {
    removeKey(GUEST_KEY, 'local')
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getAuthToken()
  const headers = new Headers(options.headers)
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json')
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const sentAt = Date.now()
  let res: Response
  try {
    res = await fetch(path, {
      ...options,
      headers,
      credentials: 'include',
    })
  } catch {
    throw new ServiceError('ERR_NETWORK', t('error.network'), 'error.network')
  }

  const receivedAt = Date.now()
  const rawServerTime = res.headers?.get?.('X-Server-Time')
  if (rawServerTime) {
    const serverMs = Number(rawServerTime)
    if (Number.isFinite(serverMs) && serverMs > 0) {
      recordRttClockSample(serverMs, sentAt, receivedAt)
    }
  }

  if (!res.ok) {
    let code = `HTTP_${res.status}`
    let message = t('error.httpStatus', { status: res.status })
    let errorKey: string | undefined = 'error.httpStatus'
    let params: Record<string, unknown> | undefined = { status: res.status }
    try {
      const body = (await res.json()) as {
        code?: string
        message?: string
        errorKey?: string
        params?: Record<string, unknown>
        detail?:
          | string
          | {
              code?: string
              message?: string
              errorKey?: string
              params?: Record<string, unknown>
            }
      }
      const detailObj = body.detail && typeof body.detail === 'object' ? body.detail : undefined
      const parsedCode = body.code ?? detailObj?.code
      const parsedErrorKey = body.errorKey ?? detailObj?.errorKey
      const parsedParams = body.params ?? detailObj?.params
      const parsedMessage =
        body.message ?? (typeof body.detail === 'string' ? body.detail : detailObj?.message)

      if (parsedCode) {
        code = parsedCode
        errorKey = parsedErrorKey
        params = parsedErrorKey ? parsedParams : undefined
      } else if (parsedErrorKey) {
        errorKey = parsedErrorKey
        params = parsedParams
      }
      if (parsedMessage) {
        message = parsedMessage
      }
    } catch {
      // ignore non-json error response
    }
    throw new ServiceError(code, message, errorKey, params, res.status)
  }

  if (res.status === 204) return undefined as T
  try {
    return (await res.json()) as T
  } catch {
    throw new ServiceError(
      'INVALID_RESPONSE',
      t('error.invalidResponse'),
      'error.invalidResponse',
      undefined,
      res.status,
    )
  }
}
