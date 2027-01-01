import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { LOCALE_OPTIONS, t as translate, useT, type Locale } from '@/i18n'
import { cn } from '@/lib/cn'
import { playSoundCue } from '@/lib/sound'
import {
  usePreferencesStore,
  type DefaultInventoryMode,
  type HeaderDisplayMode,
} from './preferencesStore'

interface ToggleRowProps {
  label: string
  description: string
  checked: boolean
  onChange: (next: boolean) => void
  action?: React.ReactNode
}

function ToggleRow({ label, description, checked, onChange, action }: ToggleRowProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line/40 py-5 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-text">{label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {action}
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={label}
          onClick={() => onChange(!checked)}
          className={cn(
            'relative inline-flex h-5.5 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors',
            checked ? 'border-gold bg-gold/30' : 'border-line bg-panel-2',
          )}
        >
          <span
            className={cn(
              'inline-block size-3.5 rounded-full shadow transition-transform',
              checked ? 'translate-x-5 bg-gold-strong' : 'translate-x-1 bg-muted',
            )}
          />
        </button>
      </div>
    </div>
  )
}

export function PreferencesSettingsPanel() {
  const { locale, setLocale, t } = useT()
  const headerDisplayMode = usePreferencesStore((s) => s.headerDisplayMode)
  const soundEnabled = usePreferencesStore((s) => s.soundEnabled)
  const invitePopupEnabled = usePreferencesStore((s) => s.invitePopupEnabled)
  const defaultInventoryMode = usePreferencesStore((s) => s.defaultInventoryMode)
  const reducedMotion = usePreferencesStore((s) => s.reducedMotion)
  const setPreference = usePreferencesStore((s) => s.setPreference)
  const resetPreferences = usePreferencesStore((s) => s.resetPreferences)

  const handleSelectLocale = (next: Locale, nativeName: string) => {
    if (next === locale) return
    setLocale(next)
    toast.success(translate('settings.prefs.languageChangedToast', { lang: nativeName }, next))
  }

  const handleReset = () => {
    resetPreferences()
    toast.success(t('settings.prefs.resetToast'))
  }

  const headerOptions: Array<{
    value: HeaderDisplayMode
    title: string
    description: string
  }> = [
    {
      value: 'hover',
      title: t('settings.prefs.headerMode.hover'),
      description: t('settings.prefs.headerMode.hoverDesc'),
    },
    {
      value: 'expanded',
      title: t('settings.prefs.headerMode.expanded'),
      description: t('settings.prefs.headerMode.expandedDesc'),
    },
  ]

  const inventoryModes: Array<{ value: DefaultInventoryMode; label: string }> = [
    { value: 'edit', label: t('settings.prefs.mode.edit') },
    { value: 'quick', label: t('settings.prefs.mode.quick') },
  ]

  return (
    <div className="divide-y divide-line/60">
      {/* 1. Language — clean horizontal hairline strip */}
      <section className="pb-8 pt-0">
        <div className="mb-4">
          <h2 className="text-base font-bold text-text">{t('settings.prefs.languageTitle')}</h2>
          <p className="mt-1 text-xs text-muted">{t('settings.prefs.languageDesc')}</p>
        </div>

        <div
          className="grid grid-cols-1 divide-y divide-line/50 border-y border-line/60 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
          role="radiogroup"
          aria-label={t('settings.prefs.languageTitle')}
        >
          {LOCALE_OPTIONS.map((opt) => {
            const active = opt.code === locale
            return (
              <button
                key={opt.code}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleSelectLocale(opt.code, opt.nativeName)}
                className={cn(
                  'relative flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors',
                  active
                    ? 'bg-gold/[0.07] text-gold-strong'
                    : 'text-text/85 hover:bg-white/[0.03] hover:text-text',
                )}
              >
                <div>
                  <div className="text-sm font-semibold">{opt.nativeName}</div>
                  <div className="mt-0.5 text-[11px] font-semibold tracking-widest text-muted uppercase">
                    {opt.shortLabel}
                  </div>
                </div>
                {active && (
                  <span aria-hidden="true" className="text-sm font-extrabold text-gold-strong">
                    ✓
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute inset-x-0 bottom-0 h-[2px] bg-gold-strong transition-transform duration-200',
                    active ? 'scale-x-100' : 'scale-x-0',
                  )}
                />
              </button>
            )
          })}
        </div>
      </section>

      {/* 2. Appearance & Header — hairline split radio + flat switch row */}
      <section className="py-8">
        <div className="mb-4">
          <h2 className="text-base font-bold text-text">{t('settings.prefs.appearanceTitle')}</h2>
          <p className="mt-1 text-xs text-muted">{t('settings.prefs.appearanceDesc')}</p>
        </div>

        <div className="mb-2">
          <p className="text-sm font-medium text-text">{t('settings.prefs.headerModeLabel')}</p>
          <p className="mt-0.5 text-xs text-muted">{t('settings.prefs.headerModeDesc')}</p>
        </div>

        <div
          className="grid grid-cols-1 divide-y divide-line/50 border-y border-line/60 sm:grid-cols-2 sm:divide-x sm:divide-y-0"
          role="radiogroup"
          aria-label={t('settings.prefs.headerModeLabel')}
        >
          {headerOptions.map((opt) => {
            const active = headerDisplayMode === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setPreference('headerDisplayMode', opt.value)}
                className={cn(
                  'relative flex cursor-pointer flex-col gap-1.5 px-4 py-4 text-left transition-colors',
                  active ? 'bg-gold/[0.06]' : 'hover:bg-white/[0.025]',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'text-sm font-semibold',
                      active ? 'text-gold-strong' : 'text-text',
                    )}
                  >
                    {opt.title}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-2.5 rotate-45 transition-colors',
                      active ? 'bg-gold-strong' : 'border border-line bg-transparent',
                    )}
                  />
                </div>
                <p className="text-xs leading-relaxed text-muted">{opt.description}</p>
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute inset-x-0 bottom-0 h-[2px] bg-gold-strong transition-transform duration-200',
                    active ? 'scale-x-100' : 'scale-x-0',
                  )}
                />
              </button>
            )
          })}
        </div>

        <ToggleRow
          label={t('settings.prefs.reducedMotionLabel')}
          description={t('settings.prefs.reducedMotionDesc')}
          checked={reducedMotion}
          onChange={(v) => setPreference('reducedMotion', v)}
        />
      </section>

      {/* 3. Sound & Notifications — flat hairline rows */}
      <section className="py-8">
        <div className="mb-1">
          <h2 className="text-base font-bold text-text">{t('settings.prefs.alertsTitle')}</h2>
          <p className="mt-1 text-xs text-muted">{t('settings.prefs.alertsDesc')}</p>
        </div>

        <ToggleRow
          label={t('settings.prefs.soundLabel')}
          description={t('settings.prefs.soundDesc')}
          checked={soundEnabled}
          onChange={(v) => setPreference('soundEnabled', v)}
          action={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => playSoundCue('test')}
              className="h-8 border-b border-gold/50 px-2 text-xs text-gold-strong hover:bg-transparent hover:border-gold-strong"
            >
              {t('settings.prefs.testSoundBtn')}
            </Button>
          }
        />

        <ToggleRow
          label={t('settings.prefs.invitePopupLabel')}
          description={t('settings.prefs.invitePopupDesc')}
          checked={invitePopupEnabled}
          onChange={(v) => setPreference('invitePopupEnabled', v)}
        />
      </section>

      {/* 4. Inventory Defaults — clean inline underline radio toggle */}
      <section className="py-8">
        <div className="mb-1">
          <h2 className="text-base font-bold text-text">{t('settings.prefs.inventoryTitle')}</h2>
          <p className="mt-1 text-xs text-muted">{t('settings.prefs.inventoryDesc')}</p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-text">{t('settings.prefs.defaultModeLabel')}</p>
            <p className="mt-0.5 text-xs text-muted">{t('settings.prefs.defaultModeDesc')}</p>
          </div>
          <div
            role="radiogroup"
            aria-label={t('settings.prefs.defaultModeLabel')}
            className="flex items-center gap-5 border-b border-line/50"
          >
            {inventoryModes.map((opt) => {
              const active = defaultInventoryMode === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setPreference('defaultInventoryMode', opt.value)}
                  className={cn(
                    '-mb-px cursor-pointer border-b-2 pb-2 text-sm font-semibold transition-colors',
                    active
                      ? 'border-gold-strong text-gold-strong'
                      : 'border-transparent text-muted hover:text-text',
                  )}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>
      </section>

      <div className="flex justify-end pt-6">
        <button
          type="button"
          onClick={handleReset}
          className="cursor-pointer border-b border-line pb-0.5 text-xs font-semibold text-muted transition hover:border-danger/70 hover:text-danger"
        >
          {t('settings.prefs.resetBtn')}
        </button>
      </div>
    </div>
  )
}
