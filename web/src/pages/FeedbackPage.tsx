import { useState } from 'react'
import { Link } from 'react-router'
import { buttonClass } from '@/components/ui/buttonStyles'
import { Segmented } from '@/components/ui/Segmented'
import { FullPageSpinner } from '@/components/ui/Spinner'
import { useAuthStore } from '@/features/auth/authStore'
import { AdminFeedbackPanel } from '@/features/feedback/AdminFeedbackPanel'
import { FeedbackSubmitForm } from '@/features/feedback/FeedbackSubmitForm'
import { useT } from '@/i18n'

type AdminViewTab = 'manage' | 'submit'

export function FeedbackPage() {
  const { t } = useT()
  const user = useAuthStore((s) => s.user)
  const status = useAuthStore((s) => s.status)
  const [adminTab, setAdminTab] = useState<AdminViewTab>('manage')
  const [refreshSignal, setRefreshSignal] = useState(0)

  if (status !== 'ready') {
    return <FullPageSpinner label={t('feedback.pageLoading')} />
  }

  const isRegistered = Boolean(user && !user.isGuest)
  const isRootAdmin = Boolean(isRegistered && user?.isSuperAdmin)

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gold-strong">{t('feedback.pageTitle')}</h1>
          <p className="text-sm text-muted">
            {isRootAdmin ? t('feedback.pageDescAdmin') : t('feedback.pageDesc')}
          </p>
        </div>

        {isRootAdmin && (
          <Segmented<AdminViewTab>
            label={t('feedback.modeAria')}
            value={adminTab}
            onChange={setAdminTab}
            options={[
              { value: 'manage', label: t('feedback.modeManage') },
              { value: 'submit', label: t('feedback.modeSubmit') },
            ]}
          />
        )}
      </div>

      {!isRegistered ? (
        <section className="panel border-gold/30 p-6">
          <h2 className="text-lg font-bold text-text">{t('feedback.requireAccountTitle')}</h2>
          <p className="mt-2 text-sm text-muted">
            {t('feedback.requireAccountDescPrefix')}{' '}
            <strong className="text-text">UID Genshin</strong>{' '}
            {t('feedback.requireAccountDescSuffix')}
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <Link to="/login?redirect=/feedback" className={buttonClass('primary', 'md')}>
              {t('feedback.loginNow')}
            </Link>
            <Link to="/register?redirect=/feedback" className={buttonClass('secondary', 'md')}>
              {t('feedback.registerAccount')}
            </Link>
          </div>
        </section>
      ) : isRootAdmin ? (
        adminTab === 'manage' ? (
          <AdminFeedbackPanel refreshSignal={refreshSignal} />
        ) : (
          <FeedbackSubmitForm
            onSubmitted={() => {
              setRefreshSignal((s) => s + 1)
            }}
          />
        )
      ) : (
        <FeedbackSubmitForm />
      )}
    </div>
  )
}
