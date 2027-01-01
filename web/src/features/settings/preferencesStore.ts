import { create } from 'zustand'
import { readJSON, writeJSON } from '@/lib/storage'

export type HeaderDisplayMode = 'hover' | 'expanded'
export type DefaultInventoryMode = 'edit' | 'quick'

export interface UserPreferences {
  headerDisplayMode: HeaderDisplayMode
  soundEnabled: boolean
  invitePopupEnabled: boolean
  defaultInventoryMode: DefaultInventoryMode
  reducedMotion: boolean
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  headerDisplayMode: 'hover',
  soundEnabled: true,
  invitePopupEnabled: true,
  defaultInventoryMode: 'edit',
  reducedMotion: false,
}

const PREFERENCES_STORAGE_KEY = 'preferences'

function sanitizePreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFERENCES }
  const obj = raw as Record<string, unknown>
  return {
    headerDisplayMode:
      obj.headerDisplayMode === 'expanded' || obj.headerDisplayMode === 'hover'
        ? obj.headerDisplayMode
        : DEFAULT_PREFERENCES.headerDisplayMode,
    soundEnabled:
      typeof obj.soundEnabled === 'boolean' ? obj.soundEnabled : DEFAULT_PREFERENCES.soundEnabled,
    invitePopupEnabled:
      typeof obj.invitePopupEnabled === 'boolean'
        ? obj.invitePopupEnabled
        : DEFAULT_PREFERENCES.invitePopupEnabled,
    defaultInventoryMode:
      obj.defaultInventoryMode === 'quick' || obj.defaultInventoryMode === 'edit'
        ? obj.defaultInventoryMode
        : DEFAULT_PREFERENCES.defaultInventoryMode,
    reducedMotion:
      typeof obj.reducedMotion === 'boolean'
        ? obj.reducedMotion
        : DEFAULT_PREFERENCES.reducedMotion,
  }
}

function loadInitialPreferences(): UserPreferences {
  return sanitizePreferences(readJSON<unknown>(PREFERENCES_STORAGE_KEY, null, 'local'))
}

function persistPreferences(prefs: UserPreferences): void {
  writeJSON(PREFERENCES_STORAGE_KEY, prefs, 'local')
}

export function syncReducedMotionAttr(reduced: boolean): void {
  if (typeof document === 'undefined' || !document.documentElement) return
  if (reduced) {
    document.documentElement.dataset.reducedMotion = 'true'
  } else {
    delete document.documentElement.dataset.reducedMotion
  }
}

function pickPreferences(state: UserPreferences): UserPreferences {
  return {
    headerDisplayMode: state.headerDisplayMode,
    soundEnabled: state.soundEnabled,
    invitePopupEnabled: state.invitePopupEnabled,
    defaultInventoryMode: state.defaultInventoryMode,
    reducedMotion: state.reducedMotion,
  }
}

interface PreferencesState extends UserPreferences {
  setPreference: <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => void
  resetPreferences: () => void
}

export const usePreferencesStore = create<PreferencesState>()((set, get) => ({
  ...loadInitialPreferences(),

  setPreference(key, value) {
    const next: UserPreferences = {
      ...pickPreferences(get()),
      [key]: value,
    }
    persistPreferences(next)
    if (key === 'reducedMotion') {
      syncReducedMotionAttr(value as boolean)
    }
    set(next)
  },

  resetPreferences() {
    const next: UserPreferences = { ...DEFAULT_PREFERENCES }
    persistPreferences(next)
    syncReducedMotionAttr(next.reducedMotion)
    set(next)
  },
}))

export function initPreferencesEffects(): void {
  syncReducedMotionAttr(usePreferencesStore.getState().reducedMotion)
}
