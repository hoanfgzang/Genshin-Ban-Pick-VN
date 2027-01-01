export type SoundCue = 'turn' | 'countdown' | 'invite' | 'test'

interface ToneStep {
  frequency: number
  start: number
  duration: number
  gain: number
  type?: OscillatorType
}

const CUE_PATTERNS: Record<SoundCue, ToneStep[]> = {
  turn: [
    { frequency: 587.33, start: 0, duration: 0.14, gain: 0.08, type: 'sine' },
    { frequency: 880, start: 0.09, duration: 0.2, gain: 0.08, type: 'sine' },
  ],
  countdown: [
    { frequency: 739.99, start: 0, duration: 0.09, gain: 0.07, type: 'triangle' },
  ],
  invite: [
    { frequency: 523.25, start: 0, duration: 0.13, gain: 0.08, type: 'sine' },
    { frequency: 659.25, start: 0.09, duration: 0.14, gain: 0.08, type: 'sine' },
    { frequency: 783.99, start: 0.18, duration: 0.24, gain: 0.09, type: 'sine' },
  ],
  test: [
    { frequency: 523.25, start: 0, duration: 0.12, gain: 0.08, type: 'sine' },
    { frequency: 783.99, start: 0.1, duration: 0.2, gain: 0.08, type: 'sine' },
  ],
}

let sharedCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new Ctor()
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {
      // Ignore autoplay restriction until user gesture
    })
  }
  return sharedCtx
}

export function playSoundCue(cue: SoundCue): void {
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    const now = ctx.currentTime
    const steps = CUE_PATTERNS[cue]
    for (const step of steps) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = step.type ?? 'sine'
      osc.frequency.setValueAtTime(step.frequency, now + step.start)

      gain.gain.setValueAtTime(0.0001, now + step.start)
      gain.gain.exponentialRampToValueAtTime(step.gain, now + step.start + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + step.start + step.duration)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + step.start)
      osc.stop(now + step.start + step.duration + 0.02)
    }
  } catch {
    // Ignore audio synthesis errors in restricted or headless environments
  }
}
