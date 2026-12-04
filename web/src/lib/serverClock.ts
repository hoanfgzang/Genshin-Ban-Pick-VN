const RTT_STALE_MS = 15_000
const RTT_TOLERANCE_MS = 50
const CLOCK_JUMP_THRESHOLD_MS = 1_500

let clockOffsetMs = 0
let hasSample = false
let hasRttSample = false
let bestRttMs = Number.POSITIVE_INFINITY
let lastRttRecordedAtMs = 0

const listeners = new Set<() => void>()

function notifyListeners(): void {
  for (const listener of listeners) {
    listener()
  }
}

/**
 * Hiệu chuẩn độ lệch đồng hồ server ↔ client theo công thức NTP-lite (trung điểm RTT).
 * `offset = serverNowMs - (clientSentAtMs + rtt / 2)`.
 */
export function recordRttClockSample(
  serverNowMs: number,
  clientSentAtMs: number,
  clientReceivedAtMs: number = Date.now(),
): void {
  if (
    !Number.isFinite(serverNowMs) ||
    !Number.isFinite(clientSentAtMs) ||
    !Number.isFinite(clientReceivedAtMs)
  ) {
    return
  }

  const rtt = Math.max(0, clientReceivedAtMs - clientSentAtMs)
  const midpoint = clientSentAtMs + rtt / 2
  const sampleOffset = serverNowMs - midpoint

  const isStale = clientReceivedAtMs - lastRttRecordedAtMs >= RTT_STALE_MS
  const isClockJump = hasSample && Math.abs(sampleOffset - clockOffsetMs) >= CLOCK_JUMP_THRESHOLD_MS
  const isBetterOrEqualRtt = rtt <= bestRttMs + RTT_TOLERANCE_MS

  if (!hasRttSample || isStale || isClockJump || isBetterOrEqualRtt) {
    const changed = !hasSample || Math.round(sampleOffset) !== Math.round(clockOffsetMs)
    clockOffsetMs = sampleOffset
    bestRttMs = isStale || isClockJump || !hasRttSample ? rtt : Math.min(bestRttMs, rtt)
    hasSample = true
    hasRttSample = true
    lastRttRecordedAtMs = clientReceivedAtMs
    if (changed) {
      notifyListeners()
    }
  }
}

/**
 * Hiệu chuẩn sơ bộ từ gói một chiều (ví dụ `match:state` không có `clientTime`).
 * Chỉ ghi đè khi chưa có mẫu RTT hoặc phát hiện đồng hồ hệ thống nhảy đột ngột (> 1.5s).
 */
export function recordOneWayClockSample(
  serverNowMs: number,
  clientReceivedAtMs: number = Date.now(),
): void {
  if (!Number.isFinite(serverNowMs) || !Number.isFinite(clientReceivedAtMs)) {
    return
  }

  const sampleOffset = serverNowMs - clientReceivedAtMs
  const isClockJump = hasSample && Math.abs(sampleOffset - clockOffsetMs) >= CLOCK_JUMP_THRESHOLD_MS

  if (!hasSample || !hasRttSample || isClockJump) {
    const changed = !hasSample || Math.round(sampleOffset) !== Math.round(clockOffsetMs)
    clockOffsetMs = sampleOffset
    hasSample = true
    if (isClockJump) {
      hasRttSample = false
      bestRttMs = Number.POSITIVE_INFINITY
    }
    if (changed) {
      notifyListeners()
    }
  }
}

export function getServerNowMs(localNowMs: number = Date.now()): number {
  return localNowMs + clockOffsetMs
}

export function getClockOffsetMs(): number {
  return clockOffsetMs
}

export function subscribeServerClock(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function resetServerClock(): void {
  clockOffsetMs = 0
  hasSample = false
  hasRttSample = false
  bestRttMs = Number.POSITIVE_INFINITY
  lastRttRecordedAtMs = 0
}
