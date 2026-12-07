import { Link } from 'react-router'
import { buttonClass } from '@/components/ui/buttonStyles'
import { useT } from '@/i18n'

export function NotFoundPage() {
  const { t } = useT()
  return (
    <div className="panel mx-auto my-12 flex max-w-md flex-col items-center gap-4 px-6 py-10 text-center">
      <span className="text-4xl font-extrabold text-gold-strong">404</span>
      <h1 className="text-xl font-bold">{t('notFound.title')}</h1>
      <p className="text-sm text-muted">{t('notFound.message')}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <Link to="/" className={buttonClass('primary', 'md')}>
          {t('common.backHome')}
        </Link>
        <Link to="/profile" className={buttonClass('secondary', 'md')}>
          {t('nav.profile')}
        </Link>
      </div>
    </div>
  )
}
