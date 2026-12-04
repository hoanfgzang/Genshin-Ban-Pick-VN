import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultRuleSetConfig } from '@/domain/ruleset'
import { recordRttClockSample, resetServerClock } from '@/lib/serverClock'
import { matchService, type MatchState } from '@/services'
import { useCountdownSeconds, useMatchSocket } from './useMatchSocket'

function makeMatchState(overrides: Partial<MatchState> = {}): MatchState {
  return {
    code: 'SYNC01',
    status: 'drafting',
    rulesetId: 'rs-1',
    rulesetName: 'Luật Chuẩn',
    ruleset: createDefaultRuleSetConfig(),
    hostUserId: 'u-blue',
    sides: {
      blue: {
        player: { userId: 'u-blue', uid: '800000001', displayName: 'Blue', ownedCount: 20 },
        ready: true,
        ownedCharacters: {},
        bans: [],
        picks: [],
        totalCost: 0,
        costPenaltySeconds: 0,
        weaponRefinementSeconds: 0,
        reserveRemainingSeconds: 120,
        overtimePenaltySeconds: 0,
        weaponsLocked: false,
        chambers: null,
        chamberDiffs: null,
        chamberTotalSeconds: null,
        finalScore: null,
        scoreSubmitted: false,
      },
      red: {
        player: { userId: 'u-red', uid: '800000002', displayName: 'Red', ownedCount: 20 },
        ready: true,
        ownedCharacters: {},
        bans: [],
        picks: [],
        totalCost: 0,
        costPenaltySeconds: 0,
        weaponRefinementSeconds: 0,
        reserveRemainingSeconds: 120,
        overtimePenaltySeconds: 0,
        weaponsLocked: false,
        chambers: null,
        chamberDiffs: null,
        chamberTotalSeconds: null,
        finalScore: null,
        scoreSubmitted: false,
      },
    },
    currentStepIndex: 0,
    turnDeadlineAt: '2026-12-04T12:00:30.000Z',
    winnerSide: null,
    createdAt: '2026-12-04T11:59:00.000Z',
    finishedAt: null,
    ...overrides,
  }
}

class MockWebSocket {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  static instances: MockWebSocket[] = []

  readonly url: string
  readyState: number = MockWebSocket.CONNECTING
  sent: string[] = []
  onopen: ((ev: Event) => void) | null = null
  onmessage: ((ev: MessageEvent) => void) | null = null
  onclose: ((ev: CloseEvent) => void) | null = null

  constructor(url: string) {
    this.url = url
    MockWebSocket.instances.push(this)
  }

  send(data: string): void {
    this.sent.push(data)
  }

  close(): void {
    if (this.readyState === MockWebSocket.CLOSED) return
    this.readyState = MockWebSocket.CLOSED
    this.onclose?.(new CloseEvent('close'))
  }

  emitOpen(): void {
    this.readyState = MockWebSocket.OPEN
    this.onopen?.(new Event('open'))
  }

  emitJson(payload: unknown): void {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(payload) }))
  }
}

describe('useCountdownSeconds with serverClock sync', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetServerClock()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows exact server remaining seconds even when local device clock is 45s fast', () => {
    // Server hiện tại: 12:00:10.000Z, deadline: 12:00:30.000Z -> còn đúng 20s
    // Máy khách bị chạy nhanh +45s: 12:00:55.000Z
    const serverNow = Date.parse('2026-12-04T12:00:10.000Z')
    const localNow = Date.parse('2026-12-04T12:00:55.000Z')
    vi.setSystemTime(localNow)

    // Chưa hiệu chuẩn -> bị hiển thị sai thành -25s
    const { result } = renderHook(() => useCountdownSeconds('2026-12-04T12:00:30.000Z'))
    expect(result.current).toBe(-25)

    // Sau khi nhận mẫu RTT từ server -> lập tức nhảy về đúng 20s
    act(() => {
      recordRttClockSample(serverNow, localNow - 40, localNow + 40)
    })
    expect(result.current).toBe(20)
  })
})

describe('useMatchSocket sync, stale guard & half-open recovery', () => {
  const originalWebSocket = globalThis.WebSocket

  beforeEach(() => {
    vi.useFakeTimers()
    resetServerClock()
    MockWebSocket.instances = []
    vi.stubGlobal('WebSocket', MockWebSocket)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.stubGlobal('WebSocket', originalWebSocket)
    vi.useRealTimers()
  })

  it('ignores out-of-order stale stateVersion under same serverEpoch, accepts new epoch, and resyncs on pong drift', async () => {
    const step1 = makeMatchState({ currentStepIndex: 1, turnDeadlineAt: '2026-12-04T12:00:30.000Z' })
    const step2 = makeMatchState({ currentStepIndex: 2, turnDeadlineAt: '2026-12-04T12:01:00.000Z' })
    const step3 = makeMatchState({ currentStepIndex: 3, turnDeadlineAt: '2026-12-04T12:01:30.000Z' })
    const restartState = makeMatchState({ currentStepIndex: 4, turnDeadlineAt: '2026-12-04T12:02:00.000Z' })

    const getSpy = vi
      .spyOn(matchService, 'get')
      .mockResolvedValueOnce(step1)
      .mockResolvedValueOnce(step3)
    vi.spyOn(matchService, 'getWebSocketUrl').mockReturnValue('ws://localhost/ws/matches/SYNC01')

    const { result } = renderHook(() => useMatchSocket('SYNC01'))

    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.state?.currentStepIndex).toBe(1)
    expect(MockWebSocket.instances).toHaveLength(1)

    const ws = MockWebSocket.instances[0]
    act(() => {
      ws.emitOpen()
    })

    // Ngay khi mở WS đã gửi ping kèm clientTime
    expect(ws.sent).toHaveLength(1)
    const sentPing = JSON.parse(ws.sent[0]) as { action: string; clientTime: number }
    expect(sentPing.action).toBe('ping')
    expect(typeof sentPing.clientTime).toBe('number')

    // Nhận stateVersion = 5 (step2) trước, rồi gói trễ stateVersion = 4 (step1) đến sau -> phải bỏ qua gói cũ
    act(() => {
      ws.emitJson({
        type: 'match:state',
        state: step2,
        serverNow: '2026-12-04T12:00:30.000Z',
        serverEpoch: 'epoch-1',
        stateVersion: 5,
      })
      ws.emitJson({
        type: 'match:state',
        state: step1,
        serverNow: '2026-12-04T12:00:29.000Z',
        serverEpoch: 'epoch-1',
        stateVersion: 4,
      })
    })
    expect(result.current.state?.currentStepIndex).toBe(2)

    // Nhận pong báo server đã lên stateVersion = 6 -> tự gọi REST resync lấy step3
    await act(async () => {
      ws.emitJson({
        type: 'pong',
        serverNow: '2026-12-04T12:01:05.000Z',
        clientTime: sentPing.clientTime,
        serverEpoch: 'epoch-1',
        stateVersion: 6,
      })
      await Promise.resolve()
    })
    expect(getSpy).toHaveBeenCalledTimes(2)
    expect(result.current.state?.currentStepIndex).toBe(3)

    // Khi server restart (đổi serverEpoch, stateVersion quay về 0) -> vẫn chấp nhận bình thường
    act(() => {
      ws.emitJson({
        type: 'match:state',
        state: restartState,
        serverNow: '2026-12-04T12:01:35.000Z',
        serverEpoch: 'epoch-2',
        stateVersion: 0,
      })
    })
    expect(result.current.state?.currentStepIndex).toBe(4)
  })

  it('closes half-open socket and reconnects when pong times out', async () => {
    vi.spyOn(matchService, 'get').mockResolvedValue(makeMatchState())
    vi.spyOn(matchService, 'getWebSocketUrl').mockReturnValue('ws://localhost/ws/matches/SYNC01')

    const { result } = renderHook(() => useMatchSocket('SYNC01'))

    await act(async () => {
      await Promise.resolve()
    })
    const firstWs = MockWebSocket.instances[0]
    act(() => {
      firstWs.emitOpen()
    })
    expect(result.current.connected).toBe(true)

    // Không trả pong sau 8s -> tự đóng socket half-open
    act(() => {
      vi.advanceTimersByTime(8_000)
    })
    expect(firstWs.readyState).toBe(MockWebSocket.CLOSED)
    expect(result.current.connected).toBe(false)

    // Sau 1.5s tự mở kết nối WebSocket mới
    act(() => {
      vi.advanceTimersByTime(1_500)
    })
    expect(MockWebSocket.instances).toHaveLength(2)
  })
})
