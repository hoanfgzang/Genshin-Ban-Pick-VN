import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getClockOffsetMs,
  getServerNowMs,
  recordOneWayClockSample,
  recordRttClockSample,
  resetServerClock,
  subscribeServerClock,
} from './serverClock'

describe('serverClock', () => {
  beforeEach(() => {
    resetServerClock()
  })

  it('calibrates accurately when client clock is 60s fast with network RTT', () => {
    // Server thực tế: 1_000_000ms. Máy khách nhanh +60_000ms.
    // Gửi ping lúc local = 1_060_000 (server = 1_000_000)
    // Server nhận lúc server = 1_000_060 (sau 60ms)
    // Client nhận pong lúc local = 1_060_120 (RTT = 120ms, midpoint = 1_060_060)
    recordRttClockSample(1_000_060, 1_060_000, 1_060_120)

    expect(getClockOffsetMs()).toBe(-60_000)
    expect(getServerNowMs(1_065_000)).toBe(1_005_000)
  })

  it('calibrates accurately when client clock is 90s slow with network RTT', () => {
    // Server thực tế: 2_000_000ms. Máy khách chậm -90_000ms.
    recordRttClockSample(2_000_040, 1_910_000, 1_910_080)

    expect(getClockOffsetMs()).toBe(90_000)
    expect(getServerNowMs(1_920_000)).toBe(2_010_000)
  })

  it('keeps low-RTT sample over a much slower spike until stale, and adapts to sudden clock jumps', () => {
    // Mẫu RTT 40ms -> offset = -5_000
    recordRttClockSample(1_000_020, 1_005_000, 1_005_040)
    expect(getClockOffsetMs()).toBe(-5_000)

    // Mẫu mạng lag đột biến RTT 800ms (lệch nhỏ < 1.5s) -> không ghi đè mẫu tốt hơn
    recordRttClockSample(1_002_200, 1_007_000, 1_007_800)
    expect(getClockOffsetMs()).toBe(-5_000)

    // Gói một chiều cũng không ghi đè mẫu RTT khi chưa nhảy giờ > 1.5s
    recordOneWayClockSample(1_003_200, 1_008_000)
    expect(getClockOffsetMs()).toBe(-5_000)

    // Người dùng đổi đồng hồ máy tính đột ngột thêm 30s -> gói một chiều phát hiện ngay
    recordOneWayClockSample(1_004_000, 1_039_000)
    expect(getClockOffsetMs()).toBe(-35_000)
  })

  it('notifies subscribers when offset changes and stops after unsubscribe', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeServerClock(listener)

    recordRttClockSample(1_000_000, 1_010_000, 1_010_000)
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    recordRttClockSample(1_020_000, 1_050_000, 1_050_000)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
