import { useState } from 'react'
import { Link } from 'react-router'
import { buttonClass } from '@/components/ui/buttonStyles'
import { Segmented } from '@/components/ui/Segmented'
import { FullPageSpinner } from '@/components/ui/Spinner'
import { useAuthStore } from '@/features/auth/authStore'
import { AdminFeedbackPanel } from '@/features/feedback/AdminFeedbackPanel'
import { FeedbackSubmitForm } from '@/features/feedback/FeedbackSubmitForm'

type AdminViewTab = 'manage' | 'submit'

export function FeedbackPage() {
  const user = useAuthStore((s) => s.user)
  const status = useAuthStore((s) => s.status)
  const [adminTab, setAdminTab] = useState<AdminViewTab>('manage')
  const [refreshSignal, setRefreshSignal] = useState(0)

  if (status !== 'ready') {
    return <FullPageSpinner label="Đang tải trang góp ý…" />
  }

  const isRegistered = Boolean(user && !user.isGuest)
  const isRootAdmin = Boolean(isRegistered && user?.isSuperAdmin)

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gold-strong">
            Đóng góp & Gợi ý Cải tiến Hệ thống
          </h1>
          <p className="text-sm text-muted">
            {isRootAdmin
              ? 'Xem xét, phân loại trạng thái và quản lý các đóng góp từ cộng đồng người chơi.'
              : 'Gửi đề xuất nâng cấp tính năng, góp ý luật chơi hoặc báo lỗi trực tiếp tới Chủ hệ thống.'}
          </p>
        </div>

        {isRootAdmin && (
          <Segmented<AdminViewTab>
            label="Chế độ trang góp ý của Chủ hệ thống"
            value={adminTab}
            onChange={setAdminTab}
            options={[
              { value: 'manage', label: 'Quản lý góp ý' },
              { value: 'submit', label: 'Gửi góp ý' },
            ]}
          />
        )}
      </div>

      {!isRegistered ? (
        <section className="panel border-gold/30 p-6">
          <h2 className="text-lg font-bold text-text">Yêu cầu tài khoản đã đăng ký</h2>
          <p className="mt-2 text-sm text-muted">
            Chỉ người dùng đã đăng ký tài khoản <strong className="text-text">UID Genshin</strong>{' '}
            mới có thể gửi đóng góp về cho máy chủ. Mọi nội dung góp ý đều được bảo mật và chỉ Chủ
            hệ thống mới có quyền xem.
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <Link to="/login?redirect=/feedback" className={buttonClass('primary', 'md')}>
              Đăng nhập ngay
            </Link>
            <Link to="/register?redirect=/feedback" className={buttonClass('secondary', 'md')}>
              Đăng ký UID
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
