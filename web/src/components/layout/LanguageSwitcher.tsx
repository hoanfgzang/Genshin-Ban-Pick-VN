import { useEffect, useRef, useState } from 'react'
import { LOCALE_OPTIONS, useT, type Locale } from '@/i18n'
import { cn } from '@/lib/cn'

interface LanguageSwitcherProps {
  variant?: 'dropdown' | 'segmented'
  className?: string
  onSelect?: () => void
}

export function LanguageSwitcher({
  variant = 'dropdown',
  className,
  onSelect,
}: LanguageSwitcherProps) {
  const { locale, setLocale, t } = useT()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const handleChoose = (next: Locale) => {
    setLocale(next)
    setOpen(false)
    onSelect?.()
  }

  if (variant === 'segmented') {
    return (
      <div
        role="group"
        aria-label={t('nav.languageAria')}
        className={cn(
          'inline-flex items-center gap-1 rounded-lg border border-line bg-bg/70 p-1',
          className,
        )}
      >
        {LOCALE_OPTIONS.map((opt) => {
          const active = opt.code === locale
          return (
            <button
              key={opt.code}
              type="button"
              onClick={() => handleChoose(opt.code)}
              aria-pressed={active}
              className={cn(
                'flex-1 cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition',
                active
                  ? 'bg-gold/20 text-gold-strong shadow-xs'
                  : 'text-muted hover:text-text',
              )}
            >
              {opt.nativeName}
            </button>
          )
        })}
      </div>
    )
  }

  const current = LOCALE_OPTIONS.find((opt) => opt.code === locale) ?? LOCALE_OPTIONS[0]

  return (
    <div ref={containerRef} className={cn('relative shrink-0', className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t('nav.languageAria')}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-panel-2/90 px-2.5 text-xs font-semibold text-text transition hover:border-gold/60 hover:text-gold-strong"
      >
        <GlobeIcon />
        <span>{current.shortLabel}</span>
        <span aria-hidden="true" className="text-[10px] text-muted">
          {open ? '▴' : '▾'}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label={t('nav.languageAria')}
          className="absolute right-0 z-50 mt-1.5 min-w-36 overflow-hidden rounded-lg border border-line bg-panel py-1 shadow-xl shadow-black/50"
        >
          {LOCALE_OPTIONS.map((opt) => {
            const active = opt.code === locale
            return (
              <button
                key={opt.code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => handleChoose(opt.code)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left text-xs font-medium transition',
                  active
                    ? 'bg-gold/15 text-gold-strong'
                    : 'text-text hover:bg-panel-2',
                )}
              >
                <span>{opt.nativeName}</span>
                <span className="text-[10px] font-bold tracking-wider opacity-75">
                  {opt.shortLabel}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function GlobeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-3.5 shrink-0 text-gold"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8" />
      <path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </svg>
  )
}
