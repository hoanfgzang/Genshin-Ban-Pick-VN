import { Link } from 'react-router'
import { buttonClass } from '@/components/ui/buttonStyles'
import { BRAND } from '@/config/brand'
import { CHARACTERS } from '@/domain/characters'
import { useAuthStore } from '@/features/auth/authStore'
import { getCharacterName, useT } from '@/i18n'
import { cn } from '@/lib/cn'

const PREVIEW = CHARACTERS.filter((c) => c.rarity === 5 && c.element)
  .slice(-12)
  .reverse()

export function HomePage() {
  const { locale, t } = useT()
  const user = useAuthStore((s) => s.user)

  const features = [
    {
      title: t('home.feature.inventory.title'),
      status: t('common.ready'),
      ready: true,
      to: '/profile',
      desc: t('home.feature.inventory.desc'),
    },
    {
      title: t('home.feature.rules.title'),
      status: t('common.ready'),
      ready: true,
      to: '/rules',
      desc: t('home.feature.rules.desc'),
    },
    {
      title: t('home.feature.match.title'),
      status: t('common.ready'),
      ready: true,
      to: '/lobby',
      desc: t('home.feature.match.desc'),
    },
  ]

  return (
    <div className="flex flex-col gap-8 py-4">
      <section className="panel relative overflow-hidden border-gold/25 px-6 py-10 text-center sm:px-10 sm:py-14">
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-4">
          <img
            src={BRAND.logo}
            alt=""
            className="size-16 drop-shadow-[0_0_24px_rgba(211,188,142,0.35)]"
          />
          <h1 className="text-3xl font-extrabold tracking-wide text-gold-strong sm:text-4xl">
            {BRAND.name}
          </h1>
          <p className="text-base text-muted sm:text-lg">{t('brand.tagline')}</p>

          <div className="mt-2 flex flex-wrap justify-center gap-3">
            {user ? (
              <>
                <Link to="/lobby" className={buttonClass('primary', 'lg')}>
                  {t('home.createMatchCta')}
                </Link>
                <Link to="/profile" className={buttonClass('secondary', 'lg')}>
                  {t('home.openInventoryCta')}
                </Link>
              </>
            ) : (
              <>
                <Link to="/login" className={buttonClass('primary', 'lg')}>
                  {t('home.loginUidCta')}
                </Link>
                <Link to="/register" className={buttonClass('secondary', 'lg')}>
                  {t('home.registerCta')}
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="mx-auto mt-10 grid max-w-3xl grid-cols-6 gap-2 sm:grid-cols-12">
          {PREVIEW.map((c) => {
            const charName = getCharacterName(c, locale)
            return (
              <div
                key={c.slug}
                title={charName}
                className="aspect-square overflow-hidden rounded-lg border border-gold/30 bg-gradient-to-br from-r5-from to-r5-to"
              >
                <img src={c.icon} alt={charName} loading="lazy" className="size-full object-cover" />
              </div>
            )
          })}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3" aria-label={t('home.featuresAria')}>
        {features.map((f) => (
          <Link
            key={f.to}
            to={f.to}
            className="panel flex flex-col gap-2.5 p-5 transition hover:border-gold/50 hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-text">{f.title}</h2>
              <span
                className={cn(
                  'shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                  f.ready ? 'bg-success/15 text-success' : 'bg-panel-2 text-muted',
                )}
              >
                {f.status}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-muted">{f.desc}</p>
          </Link>
        ))}
      </section>
    </div>
  )
}
