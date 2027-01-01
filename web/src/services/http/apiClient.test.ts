import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorMessage } from '@/features/auth/authStore'
import { useI18nStore } from '@/i18n'
import { ServiceError } from '../types'
import { apiRequest } from './apiClient'

describe('services/http/apiClient error codes', () => {
  beforeEach(() => {
    useI18nStore.getState().setLocale('vi')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('ném mã lỗi ERR_NETWORK khi fetch thất bại và không lộ nội dung Backend/Python', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))

    let caught: unknown
    try {
      await apiRequest('/api/health')
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ServiceError)
    const serviceErr = caught as ServiceError
    expect(serviceErr.code).toBe('ERR_NETWORK')
    expect(serviceErr.errorKey).toBe('error.network')

    const formatted = errorMessage(serviceErr)
    expect(formatted.startsWith('[ERR_NETWORK]')).toBe(true)
    expect(formatted.toLowerCase()).not.toContain('python')
    expect(formatted.toLowerCase()).not.toContain('backend')
  })

  it('trả mã HTTP_<status> cho phản hồi lỗi không phải JSON (vd: 502 Bad Gateway)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<html>Bad Gateway</html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html' },
      }),
    )

    let caught: unknown
    try {
      await apiRequest('/api/rulesets')
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ServiceError)
    const serviceErr = caught as ServiceError
    expect(serviceErr.code).toBe('HTTP_502')
    expect(serviceErr.status).toBe(502)
    expect(errorMessage(serviceErr).startsWith('[HTTP_502]')).toBe(true)
  })

  it('giữ nguyên mã nghiệp vụ JSON (vd: EMAIL_TAKEN) và gắn status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'EMAIL_TAKEN',
          errorKey: 'error.auth.emailTaken',
          message: 'Email này đã được sử dụng.',
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    let caught: unknown
    try {
      await apiRequest('/api/auth/me', { method: 'PATCH' })
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ServiceError)
    const serviceErr = caught as ServiceError
    expect(serviceErr.code).toBe('EMAIL_TAKEN')
    expect(serviceErr.status).toBe(409)
    expect(errorMessage(serviceErr)).toBe('[EMAIL_TAKEN] Email này đã được sử dụng.')
  })

  it('trả mã INVALID_RESPONSE khi phản hồi 200 không phải JSON hợp lệ', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('not-json', { status: 200, headers: { 'Content-Type': 'text/plain' } }),
    )

    let caught: unknown
    try {
      await apiRequest('/api/health')
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ServiceError)
    expect((caught as ServiceError).code).toBe('INVALID_RESPONSE')
    expect(errorMessage(caught).startsWith('[INVALID_RESPONSE]')).toBe(true)
  })

  it('errorMessage luôn trả [UNKNOWN_ERROR] cho lỗi lạ không phải ServiceError và không lộ message nội bộ', () => {
    const formatted = errorMessage(new Error('secret internal boom'))
    expect(formatted.startsWith('[UNKNOWN_ERROR]')).toBe(true)
    expect(formatted).not.toContain('secret internal boom')
  })
})
