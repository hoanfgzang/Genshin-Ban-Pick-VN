import { type ComponentType, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router'
import { Toaster } from '@/components/ui/Toaster'
import { BRAND } from '@/config/brand'
import { useAuthStore } from '@/features/auth/authStore'
import { useActiveMatchRedirect } from '@/features/match/useActiveMatchRedirect'
import { IncomingInvitePopup } from '@/features/notifications/IncomingInvitePopup'
import { NewCharactersPromptDialog } from '@/features/notifications/NewCharactersPromptDialog'
import { NotificationsDialog } from '@/features/notifications/NotificationsDialog'
import { useNotificationStore } from '@/features/notifications/notificationStore'
import { useNotificationSocket } from '@/features/notifications/useNotificationSocket'
import { usePreferencesStore } from '@/features/settings/preferencesStore'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { LanguageSwitcher } from './LanguageSwitcher'
import {
  AdminNavIcon,
  BellNavIcon,
  CloseNavIcon,
  FeedbackNavIcon,
  HomeNavIcon,
  InventoryNavIcon,
  LobbyNavIcon,
  MenuLogoIcon,
  PlayersNavIcon,
  RulesNavIcon,
} from './NavIcons'
import { NotificationBell } from './NotificationBell'
import { UserMenu } from './UserMenu'

interface NavItem {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
}

export function AppShell() {
  const { t } = useT()
  const location = useLocation()
  const isMatchPage = Boolean(useMatch('/match/:code'))
  const user = useAuthStore((s) => s.user)
  const headerDisplayMode = usePreferencesStore((s) => s.headerDisplayMode)
  const unreadCount = useNotificationStore((s) => s.unreadCount)
  useNotificationSocket()
  const activeMatchBanner = useActiveMatchRedirect()

  const baseNav: NavItem[] = [
    { to: '/', label: t('nav.home'), icon: HomeNavIcon },
    { to: '/profile', label: t('nav.profile'), icon: InventoryNavIcon },
    { to: '/rules', label: t('nav.rules'), icon: RulesNavIcon },
    { to: '/lobby', label: t('nav.lobby'), icon: LobbyNavIcon },
    { to: '/players', label: t('nav.players'), icon: PlayersNavIcon },
    { to: '/feedback', label: t('nav.feedback'), icon: FeedbackNavIcon },
  ]
  const navItems = user?.isSuperAdmin
    ? [...baseNav, { to: '/admin/users', label: t('nav.adminUsers'), icon: AdminNavIcon }]
    : baseNav

  const desktopGridCols = {
    gridTemplateColumns: `repeat(${navItems.length + 1}, minmax(0, 1fr))`,
  }

  const routeKey = location.key || location.pathname
  const [openAtKey, setOpenAtKey] = useState<string | null>(null)
  const [expandedAtKey, setExpandedAtKey] = useState<string | null>(null)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const closeTimerRef = useRef<number | null>(null)

  const menuOpen = openAtKey === routeKey
  const hoverExpanded = headerDisplayMode === 'hover' && expandedAtKey === routeKey
  const toggleMenu = () => setOpenAtKey((cur) => (cur === routeKey ? null : routeKey))
  const closeMenu = () => setOpenAtKey(null)

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }

  const openHoverPanel = () => {
    if (headerDisplayMode !== 'hover') return
    clearCloseTimer()
    setExpandedAtKey(routeKey)
  }

  const scheduleCloseHoverPanel = () => {
    clearCloseTimer()
    closeTimerRef.current = window.setTimeout(() => {
      setExpandedAtKey(null)
      closeTimerRef.current = null
    }, 150)
  }

  const closeHoverPanel = () => {
    clearCloseTimer()
    setExpandedAtKey(null)
  }

  const openNotifications = () => {
    closeHoverPanel()
    closeMenu()
    setNotificationsOpen(true)
  }

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!menuOpen && !hoverExpanded) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenAtKey(null)
        setExpandedAtKey(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [menuOpen, hoverExpanded])

  const activeNavItem = navItems.find((item) =>
    item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to),
  )
  const activeLabel =
    activeNavItem?.label ??
    (isMatchPage
      ? t('nav.matchRoom')
      : location.pathname.startsWith('/settings')
        ? t('nav.settings')
        : location.pathname.startsWith('/login')
          ? t('nav.login')
          : location.pathname.startsWith('/register')
            ? t('nav.register')
            : t('nav.home'))

  const mobileContainerCls = isMatchPage
    ? 'mx-auto w-full max-w-[1680px] px-2 sm:px-4'
    : 'mx-auto w-full max-w-7xl px-2 sm:px-4'

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 h-14 border-b border-line/60 bg-bg/92 backdrop-blur-md">
        {/* Desktop (>= lg): spaced unboxed logos + connected full-replace drop-down curtain */}
        <div className="relative hidden h-14 lg:block">
          {/* Compact Top Bar — fades & hides when drop-down curtain appears */}
          <div
            aria-hidden={hoverExpanded || undefined}
            className={cn(
              'mx-auto h-14 max-w-7xl px-6 transition-all duration-200 ease-out',
              headerDisplayMode === 'hover'
                ? 'grid grid-cols-[220px_minmax(0,1fr)_220px] items-center xl:grid-cols-[260px_minmax(0,1fr)_260px]'
                : 'flex items-center justify-between gap-6',
              hoverExpanded
                ? 'pointer-events-none -translate-y-1.5 opacity-0'
                : 'translate-y-0 opacity-100',
            )}
          >
            {headerDisplayMode === 'hover' ? (
              <>
                <div
                  className="flex items-center"
                  onMouseEnter={openHoverPanel}
                  onMouseLeave={scheduleCloseHoverPanel}
                  onFocus={openHoverPanel}
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      scheduleCloseHoverPanel()
                    }
                  }}
                >
                  <Link
                    to="/"
                    aria-label={BRAND.name}
                    title={BRAND.name}
                    className="group flex shrink-0 items-center py-2 transition"
                  >
                    <img
                      src={BRAND.logo}
                      alt=""
                      className="size-8 shrink-0 transition duration-200 group-hover:scale-105 group-hover:drop-shadow-[0_0_12px_rgba(211,188,142,0.45)]"
                    />
                  </Link>
                </div>

                <nav
                  aria-label={t('nav.mainAria')}
                  style={desktopGridCols}
                  onMouseEnter={openHoverPanel}
                  onMouseLeave={scheduleCloseHoverPanel}
                  onFocus={openHoverPanel}
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      scheduleCloseHoverPanel()
                    }
                  }}
                  className="grid w-full items-center"
                >
                  {navItems.map((item) => {
                    const Icon = item.icon
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === '/'}
                        aria-label={item.label}
                        title={item.label}
                        tabIndex={hoverExpanded ? -1 : 0}
                        className={({ isActive }) =>
                          cn(
                            'group relative flex h-14 items-center justify-center transition-colors',
                            isActive ? 'text-gold-strong' : 'text-muted hover:text-gold-strong',
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <Icon className="size-5 shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-110" />
                            <span
                              aria-hidden="true"
                              className={cn(
                                'absolute bottom-0 left-1/2 h-[2px] w-7 -translate-x-1/2 bg-gold-strong transition-transform duration-200',
                                isActive
                                  ? 'scale-x-100'
                                  : 'scale-x-0 group-hover:scale-x-75',
                              )}
                            />
                          </>
                        )}
                      </NavLink>
                    )
                  })}
                  <button
                    type="button"
                    aria-label={t('notifications.title')}
                    title={t('notifications.title')}
                    tabIndex={hoverExpanded ? -1 : 0}
                    onClick={openNotifications}
                    className="group relative flex h-14 cursor-pointer items-center justify-center text-muted transition-colors hover:text-gold-strong"
                  >
                    <span className="relative">
                      <BellNavIcon className="size-5 shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-110" />
                      {unreadCount > 0 && (
                        <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-extrabold text-white">
                          {unreadCount > 9 ? '9+' : unreadCount}
                        </span>
                      )}
                    </span>
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-1/2 h-[2px] w-7 -translate-x-1/2 scale-x-0 bg-gold-strong transition-transform duration-200 group-hover:scale-x-75"
                    />
                  </button>
                </nav>
              </>
            ) : (
              <div className="flex min-w-0 flex-1 items-center gap-8">
                <Link
                  to="/"
                  aria-label={BRAND.name}
                  title={BRAND.name}
                  className="group flex shrink-0 items-center gap-2.5 py-2 transition"
                >
                  <img
                    src={BRAND.logo}
                    alt=""
                    className="size-8 shrink-0 transition duration-200 group-hover:scale-105 group-hover:drop-shadow-[0_0_12px_rgba(211,188,142,0.45)]"
                  />
                  <span className="truncate text-sm font-extrabold tracking-wide text-gold-strong">
                    {BRAND.name}
                  </span>
                </Link>

                <span className="h-5 w-px shrink-0 bg-line/60" aria-hidden="true" />

                <nav
                  aria-label={t('nav.mainAria')}
                  className="flex min-w-0 items-center gap-6 overflow-x-auto scrollbar-none [&::-webkit-scrollbar]:hidden"
                >
                  {navItems.map((item) => {
                    const Icon = item.icon
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === '/'}
                        className={({ isActive }) =>
                          cn(
                            'group relative flex h-14 shrink-0 items-center gap-2 text-sm font-medium whitespace-nowrap transition-colors',
                            isActive ? 'text-gold-strong' : 'text-muted hover:text-text',
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <Icon className="size-4.5 shrink-0" />
                            <span>{item.label}</span>
                            <span
                              aria-hidden="true"
                              className={cn(
                                'absolute inset-x-0 bottom-0 h-[2px] bg-gold-strong transition-transform duration-200',
                                isActive
                                  ? 'scale-x-100'
                                  : 'scale-x-0 group-hover:scale-x-100',
                              )}
                            />
                          </>
                        )}
                      </NavLink>
                    )
                  })}
                  <button
                    type="button"
                    onClick={openNotifications}
                    className="group relative flex h-14 shrink-0 cursor-pointer items-center gap-2 text-sm font-medium whitespace-nowrap text-muted transition-colors hover:text-text"
                  >
                    <span className="relative">
                      <BellNavIcon className="size-4.5 shrink-0" />
                      {unreadCount > 0 && (
                        <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-extrabold text-white">
                          {unreadCount > 9 ? '9+' : unreadCount}
                        </span>
                      )}
                    </span>
                    <span>{t('notifications.title')}</span>
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] scale-x-0 bg-gold-strong transition-transform duration-200 group-hover:scale-x-100"
                    />
                  </button>
                </nav>
              </div>
            )}

            <div className="flex shrink-0 items-center justify-end gap-2.5">
              <UserMenu />
            </div>
          </div>

          {/* Connected Drop-down Curtain (drops from top-0, hides/replaces compact header!) */}
          {headerDisplayMode === 'hover' && (
            <div
              role="region"
              aria-label={t('nav.expandedNavAria')}
              aria-hidden={!hoverExpanded}
              onMouseEnter={openHoverPanel}
              onMouseLeave={scheduleCloseHoverPanel}
              className={cn(
                'header-dropdown-panel absolute inset-x-0 top-0 z-40 border-b border-gold/30 bg-bg/98 shadow-[0_24px_64px_rgba(0,0,0,0.78)] backdrop-blur-xl transition-all duration-250 ease-out',
                hoverExpanded
                  ? 'pointer-events-auto translate-y-0 opacity-100'
                  : 'pointer-events-none -translate-y-2.5 opacity-0',
              )}
            >
              {/* Top horizontal gold hairline anchoring every connector stem */}
              <div
                aria-hidden="true"
                className="h-px w-full bg-gradient-to-r from-transparent via-gold/45 to-transparent"
              />

              <div className="mx-auto max-w-7xl px-6">
                <div className="grid grid-cols-[220px_minmax(0,1fr)_220px] items-start xl:grid-cols-[260px_minmax(0,1fr)_260px]">
                  {/* Left Brand Lockup — exact same column width as compact bar */}
                  <div className="flex items-center self-center border-r border-line/50 py-4 pr-5">
                    <Link
                      to="/"
                      tabIndex={hoverExpanded ? 0 : -1}
                      onClick={closeHoverPanel}
                      className="group flex items-center gap-3 transition"
                    >
                      <img
                        src={BRAND.logo}
                        alt=""
                        className="size-9 shrink-0 transition duration-200 group-hover:scale-105 group-hover:drop-shadow-[0_0_14px_rgba(211,188,142,0.45)]"
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="truncate text-sm font-extrabold tracking-wide text-gold-strong">
                          {BRAND.name}
                        </div>
                        <div className="mt-1 text-[11px] leading-snug text-muted">
                          {t('brand.tagline')}
                        </div>
                      </div>
                    </Link>
                  </div>

                  {/* Connected Nav Columns: pixel-locked to compact bar center track */}
                  <div
                    style={desktopGridCols}
                    className="grid w-full items-start"
                  >
                    {navItems.map((item, idx) => {
                      const Icon = item.icon
                      const stemDelay = hoverExpanded ? `${idx * 28}ms` : '0ms'
                      const itemDelay = hoverExpanded ? `${idx * 28 + 40}ms` : '0ms'
                      return (
                        <div key={item.to} className="flex flex-col items-center">
                          {/* Origin diamond node + animated vertical connector stem */}
                          <div aria-hidden="true" className="flex flex-col items-center">
                            <span
                              style={{ transitionDelay: stemDelay }}
                              className={cn(
                                'mt-2 size-1.5 rotate-45 bg-gold-strong transition-transform duration-200',
                                hoverExpanded ? 'scale-100' : 'scale-0',
                              )}
                            />
                            <span
                              style={{ transitionDelay: stemDelay }}
                              className={cn(
                                'h-5 w-px origin-top bg-gradient-to-b from-gold-strong/85 via-gold/45 to-gold/10 transition-transform duration-300 ease-out',
                                hoverExpanded ? 'scale-y-100' : 'scale-y-0',
                              )}
                            />
                          </div>

                          {/* Connected Dropdown Action (unboxed editorial button) */}
                          <NavLink
                            to={item.to}
                            end={item.to === '/'}
                            tabIndex={hoverExpanded ? 0 : -1}
                            onClick={closeHoverPanel}
                            style={{ transitionDelay: itemDelay }}
                            className={({ isActive }) =>
                              cn(
                                'group relative flex w-full flex-col items-center gap-1.5 px-2 pt-2 pb-4 text-center transition-all duration-300 ease-out',
                                hoverExpanded
                                  ? 'translate-y-0 opacity-100'
                                  : '-translate-y-2.5 opacity-0',
                                isActive
                                  ? 'text-gold-strong'
                                  : 'text-text/80 hover:text-gold-strong',
                              )
                            }
                          >
                            {({ isActive }) => (
                              <>
                                <Icon className="size-5 shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-110" />
                                <span className="text-xs font-semibold tracking-wide whitespace-nowrap">
                                  {item.label}
                                </span>
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    'mt-0.5 h-[2px] w-8 origin-center bg-gold-strong transition-transform duration-200',
                                    isActive
                                      ? 'scale-x-100'
                                      : 'scale-x-0 group-hover:scale-x-100',
                                  )}
                                />
                              </>
                            )}
                          </NavLink>
                        </div>
                      )
                    })}
                    {/* Connected Notifications Column */}
                    <div className="flex flex-col items-center">
                      <div aria-hidden="true" className="flex flex-col items-center">
                        <span
                          style={{
                            transitionDelay: hoverExpanded ? `${navItems.length * 28}ms` : '0ms',
                          }}
                          className={cn(
                            'mt-2 size-1.5 rotate-45 bg-gold-strong transition-transform duration-200',
                            hoverExpanded ? 'scale-100' : 'scale-0',
                          )}
                        />
                        <span
                          style={{
                            transitionDelay: hoverExpanded ? `${navItems.length * 28}ms` : '0ms',
                          }}
                          className={cn(
                            'h-5 w-px origin-top bg-gradient-to-b from-gold-strong/85 via-gold/45 to-gold/10 transition-transform duration-300 ease-out',
                            hoverExpanded ? 'scale-y-100' : 'scale-y-0',
                          )}
                        />
                      </div>

                      <button
                        type="button"
                        tabIndex={hoverExpanded ? 0 : -1}
                        onClick={openNotifications}
                        style={{
                          transitionDelay: hoverExpanded
                            ? `${navItems.length * 28 + 40}ms`
                            : '0ms',
                        }}
                        className={cn(
                          'group relative flex w-full cursor-pointer flex-col items-center gap-1.5 px-2 pt-2 pb-4 text-center text-text/80 transition-all duration-300 ease-out hover:text-gold-strong',
                          hoverExpanded
                            ? 'translate-y-0 opacity-100'
                            : '-translate-y-2.5 opacity-0',
                        )}
                      >
                        <span className="relative">
                          <BellNavIcon className="size-5 shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-110" />
                          {unreadCount > 0 && (
                            <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-extrabold text-white">
                              {unreadCount > 9 ? '9+' : unreadCount}
                            </span>
                          )}
                        </span>
                        <span className="text-xs font-semibold tracking-wide whitespace-nowrap">
                          {t('notifications.title')}
                        </span>
                        <span
                          aria-hidden="true"
                          className="mt-0.5 h-[2px] w-8 origin-center scale-x-0 bg-gold-strong transition-transform duration-200 group-hover:scale-x-100"
                        />
                      </button>
                    </div>
                  </div>

                  {/* Minimal dismiss trigger aligned to the right edge */}
                  <div className="flex items-center justify-end self-center py-4 pl-2">
                    <button
                      type="button"
                      tabIndex={hoverExpanded ? 0 : -1}
                      onClick={closeHoverPanel}
                      aria-label={t('nav.collapse')}
                      title={t('nav.collapse')}
                      className="flex size-10 cursor-pointer items-center justify-center text-muted transition hover:text-gold-strong"
                    >
                      <CloseNavIcon className="size-5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Mobile & Portrait Tablet (< lg): LEFT menu logo icon + slide-over left sidebar */}
        <div className="h-full lg:hidden">
          <div className={cn(mobileContainerCls, 'flex h-full items-center justify-between gap-2')}>
            <div className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                onClick={toggleMenu}
                aria-expanded={menuOpen}
                aria-controls="mobile-left-drawer"
                aria-label={menuOpen ? t('nav.closeMenuAria') : t('nav.openMenuAria')}
                className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center text-gold-strong transition hover:text-text"
              >
                {menuOpen ? <CloseNavIcon className="size-5.5" /> : <MenuLogoIcon className="size-5.5" />}
              </button>

              <Link
                to="/"
                aria-label={BRAND.name}
                className="flex shrink-0 items-center gap-2 pr-1"
              >
                <img src={BRAND.logo} alt="" className="size-7 shrink-0" />
              </Link>

              <span className="h-4 w-px shrink-0 bg-line/70" aria-hidden="true" />
              <span className="truncate pl-2 text-sm font-semibold text-text">{activeLabel}</span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <NotificationBell />
              <UserMenu compact />
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Left Slide-Over Sidebar (mounted outside <header> so backdrop-blur never traps position:fixed) */}
      {menuOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={closeMenu}
            className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] lg:hidden"
          />
          <aside
            id="mobile-left-drawer"
            aria-label={t('nav.mainAria')}
            className="mobile-left-drawer fixed inset-y-0 left-0 z-50 flex w-[min(19rem,84vw)] flex-col border-r border-line/70 bg-bg shadow-2xl shadow-black/85 lg:hidden"
          >
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-line/60 px-4">
              <Link
                to="/"
                onClick={closeMenu}
                className="flex min-w-0 items-center gap-2.5"
              >
                <img src={BRAND.logo} alt="" className="size-7 shrink-0" />
                <span className="truncate text-sm font-extrabold tracking-wide text-gold-strong">
                  {BRAND.name}
                </span>
              </Link>
              <button
                type="button"
                onClick={closeMenu}
                aria-label={t('nav.closeMenuAria')}
                className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center text-muted transition hover:text-gold-strong"
              >
                <CloseNavIcon className="size-5" />
              </button>
            </div>

            <nav
              aria-label={t('nav.allTabsNavAria')}
              className="flex-1 overflow-y-auto py-3"
            >
              {navItems.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={closeMenu}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-12 items-center gap-3.5 border-l-2 px-5 text-sm font-medium transition-colors',
                        isActive
                          ? 'border-gold-strong bg-gold/[0.08] font-semibold text-gold-strong'
                          : 'border-transparent text-muted hover:bg-white/[0.03] hover:text-text',
                      )
                    }
                  >
                    <Icon className="size-5 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                )
              })}
            </nav>

            <div className="flex shrink-0 flex-col gap-4 border-t border-line/60 px-4 py-4">
              <LanguageSwitcher variant="segmented" className="w-full" />
              <UserMenu variant="drawer" onNavigate={closeMenu} />
            </div>
          </aside>
        </>
      )}

      <main
        className={cn(
          'mx-auto w-full flex-1',
          isMatchPage
            ? 'max-w-[1760px] px-2.5 py-2.5 sm:px-4 xl:px-5 xl:py-3'
            : 'max-w-7xl px-3.5 py-4 sm:px-4 sm:py-6',
        )}
      >
        {activeMatchBanner && !isMatchPage && (
          <div
            role="status"
            className="panel mb-4 flex flex-wrap items-center justify-between gap-2 border-gold/50 bg-gold/10 px-4 py-2.5 text-xs sm:text-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'rounded px-1.5 py-0.5 text-[10px] font-black uppercase',
                  activeMatchBanner.paused
                    ? 'bg-danger/20 text-danger'
                    : 'bg-success/20 text-success',
                )}
              >
                {activeMatchBanner.format === '3v3' ? '3v3 · BETA' : activeMatchBanner.format.toUpperCase()}
              </span>
              <span className="text-text">
                {t('match.reconnect.bannerText', { code: activeMatchBanner.code })}
              </span>
            </div>
            <Link
              to={`/match/${activeMatchBanner.code}`}
              className="rounded-md bg-gold px-3 py-1.5 text-xs font-bold text-bg transition hover:bg-gold-strong"
            >
              {t('match.reconnect.returnBtn', { code: activeMatchBanner.code })}
            </Link>
          </div>
        )}
        <Outlet />
      </main>

      <footer className="border-t border-line/50 py-4 text-center text-xs text-muted">
        {BRAND.name} · {t('brand.footer')}
      </footer>
      <IncomingInvitePopup />
      <NotificationsDialog open={notificationsOpen} onOpenChange={setNotificationsOpen} />
      <NewCharactersPromptDialog />
      <Toaster />
    </div>
  )
}
