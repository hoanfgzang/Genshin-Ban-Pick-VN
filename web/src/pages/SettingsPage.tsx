import { useSearchParams } from 'react-router'
import { SettingsNavIcon } from '@/components/layout/NavIcons'
import { useAuthStore } from '@/features/auth/authStore'
import { PreferencesSettingsPanel } from '@/features/settings/PreferencesSettingsPanel'
import { ProfileSettingsPanel } from '@/features/settings/ProfileSettingsPanel'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'

type SettingsTab = 'profile' | 'preferences'

export function SettingsPage() {
  const { t } = useT()
  const user = useAuthStore((s) => s.user)
  const [searchParams, setSearchParams] = useSearchParams()

  const rawTab = searchParams.get('tab')
  const defaultTab: SettingsTab = user && !user.isGuest ? 'profile' : 'preferences'
  const activeTab: SettingsTab =
    rawTab === 'profile' || rawTab === 'preferences' ? rawTab : defaultTab

  const selectTab = (tab: SettingsTab) => {
    setSearchParams({ tab }, { replace: true })
  }

  const tabs: Array<{
    id: SettingsTab
    label: string
    desc: string
    icon: React.ReactNode
  }> = [
    {
      id: 'profile',
      label: t('settings.tab.profile'),
      desc: t('settings.tab.profileDesc'),
      icon: (
        <svg
          viewBox="0 0 24 24"
          className="size-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          aria-hidden="true"
        >
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6" />
        </svg>
      ),
    },
    {
      id: 'preferences',
      label: t('settings.tab.preferences'),
      desc: t('settings.tab.preferencesDesc'),
      icon: <SettingsNavIcon className="size-4" />,
    },
  ]

  return (
    <div className="flex flex-col gap-8 pb-8">
      <header className="flex flex-col gap-1.5 border-b border-line/60 pb-5">
        <h1 className="text-2xl font-extrabold tracking-tight text-gold-strong sm:text-3xl">
          {t('settings.pageTitle')}
        </h1>
        <p className="max-w-2xl text-sm text-muted">{t('settings.pageSubtitle')}</p>
      </header>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[230px_1fr] lg:items-start lg:gap-12">
        <nav
          aria-label={t('settings.tabsAria')}
          role="tablist"
          className="flex gap-6 border-b border-line/60 lg:sticky lg:top-20 lg:flex-col lg:gap-1 lg:border-b-0"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(tab.id)}
                className={cn(
                  'group -mb-px flex cursor-pointer items-center gap-2.5 border-b-2 pb-3 text-left transition-colors lg:mb-0 lg:items-start lg:border-b-0 lg:border-l-2 lg:py-2.5 lg:pl-4',
                  active
                    ? 'border-gold-strong text-gold-strong'
                    : 'border-transparent text-muted hover:border-line hover:text-text lg:border-line/40',
                )}
              >
                <span className="mt-0.5 shrink-0">{tab.icon}</span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold leading-snug">{tab.label}</div>
                  <div className="mt-0.5 hidden text-xs leading-snug text-muted/85 lg:block">
                    {tab.desc}
                  </div>
                </div>
              </button>
            )
          })}
        </nav>

        <div className="min-w-0 max-w-3xl">
          {activeTab === 'profile' ? <ProfileSettingsPanel /> : <PreferencesSettingsPanel />}
        </div>
      </div>
    </div>
  )
}
