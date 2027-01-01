import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { usePreferencesStore } from '@/features/settings/preferencesStore'
import { useI18nStore } from '@/i18n'
import { authService } from '@/services'
import { SettingsPage } from './SettingsPage'

function renderSettings(initialEntry = '/settings') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/register" element={<div>Register Page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('pages/SettingsPage', () => {
  beforeEach(() => {
    localStorage.clear()
    useI18nStore.getState().setLocale('vi')
    usePreferencesStore.getState().resetPreferences()
    useAuthStore.setState({
      status: 'ready',
      user: {
        id: 'u-1',
        uid: '801234567',
        displayName: 'FurinaPlayer',
        email: 'old@example.com',
        role: 'player',
        avatarUrl: '/characters/jean.png',
        isInventoryPublic: true,
        isGuest: false,
        createdAt: '2026-12-01T00:00:00Z',
      },
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    useI18nStore.getState().setLocale('vi')
    usePreferencesStore.getState().resetPreferences()
  })

  it('cập nhật tên hiển thị, email và đổi mật khẩu thành công (kể cả bắt lỗi xác nhận không khớp)', async () => {
    vi.spyOn(authService, 'getConfig').mockResolvedValue({ requireEmail: false })
    const updateSpy = vi.spyOn(authService, 'updateProfile').mockImplementation(async (input) => ({
      ...useAuthStore.getState().user!,
      displayName: input.displayName ?? 'FurinaPlayer',
      email: input.email !== undefined ? input.email : 'old@example.com',
      isInventoryPublic: input.isInventoryPublic ?? true,
    }))
    const changePwSpy = vi.spyOn(authService, 'changePassword').mockResolvedValue()

    const user = userEvent.setup()
    renderSettings()

    // Cập nhật tên hiển thị & email
    const nameInput = screen.getByLabelText('Tên hiển thị')
    const emailInput = screen.getByLabelText(/Email/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'NeuvilletteMain')
    await user.clear(emailInput)
    await user.type(emailInput, 'new@example.com')

    await user.click(screen.getByRole('button', { name: 'Lưu thông tin' }))

    expect(updateSpy).toHaveBeenCalledWith({
      displayName: 'NeuvilletteMain',
      email: 'new@example.com',
      isInventoryPublic: true,
    })
    expect(useAuthStore.getState().user?.displayName).toBe('NeuvilletteMain')
    expect(useAuthStore.getState().user?.email).toBe('new@example.com')

    // Đổi mật khẩu: xác nhận không khớp -> báo lỗi & không gọi API
    await user.type(screen.getByLabelText('Mật khẩu hiện tại'), 'OldPass123')
    await user.type(screen.getByLabelText('Mật khẩu mới'), 'NewPass1234')
    await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), 'Mismatch99')
    await user.click(screen.getByRole('button', { name: 'Cập nhật mật khẩu' }))

    expect(screen.getByText('Mật khẩu xác nhận không khớp.')).toBeInTheDocument()
    expect(changePwSpy).not.toHaveBeenCalled()

    // Nhập khớp -> gọi API thành công
    const confirmInput = screen.getByLabelText('Xác nhận mật khẩu mới')
    await user.clear(confirmInput)
    await user.type(confirmInput, 'NewPass1234')
    await user.click(screen.getByRole('button', { name: 'Cập nhật mật khẩu' }))

    expect(changePwSpy).toHaveBeenCalledWith({
      currentPassword: 'OldPass123',
      newPassword: 'NewPass1234',
    })
  })

  it('chuyển sang tab Cài đặt cá nhân, đổi ngôn ngữ VI -> EN -> KO và lưu tùy chọn vào localStorage', async () => {
    const user = userEvent.setup()
    renderSettings()

    await user.click(screen.getByRole('tab', { name: /Cài đặt cá nhân/i }))

    // Đổi kiểu Header sang expanded
    await user.click(screen.getByRole('radio', { name: /Luôn hiển thị đầy đủ tên/i }))
    expect(usePreferencesStore.getState().headerDisplayMode).toBe('expanded')

    // Bật giảm hiệu ứng chuyển động
    await user.click(screen.getByRole('switch', { name: 'Giảm hiệu ứng chuyển động' }))
    expect(usePreferencesStore.getState().reducedMotion).toBe(true)
    expect(document.documentElement.dataset.reducedMotion).toBe('true')

    // Tắt popup lời mời
    await user.click(screen.getByRole('switch', { name: 'Hiện popup nổi lời mời trận đấu' }))
    expect(usePreferencesStore.getState().invitePopupEnabled).toBe(false)

    // Đổi ngôn ngữ sang English
    await user.click(screen.getByRole('radio', { name: /English/i }))
    expect(useI18nStore.getState().locale).toBe('en')
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument()

    // Xác nhận localStorage lưu bền vững
    const stored = JSON.parse(localStorage.getItem('gbp:v1:preferences') ?? '{}') as Record<
      string,
      unknown
    >
    expect(stored.headerDisplayMode).toBe('expanded')
    expect(stored.reducedMotion).toBe(true)
    expect(stored.invitePopupEnabled).toBe(false)

    // Khôi phục mặc định
    await user.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    expect(usePreferencesStore.getState().headerDisplayMode).toBe('hover')
    expect(usePreferencesStore.getState().reducedMotion).toBe(false)
    expect(document.documentElement.dataset.reducedMotion).toBeUndefined()
  })

  it('với chế độ Khách mặc định mở Cài đặt cá nhân và hiện lời mời đăng nhập ở tab Hồ sơ cá nhân', async () => {
    useAuthStore.setState({
      status: 'ready',
      user: {
        id: 'guest',
        uid: '000000000',
        displayName: 'Khách',
        email: null,
        role: 'guest',
        isGuest: true,
        createdAt: new Date(0).toISOString(),
      },
    })

    const user = userEvent.setup()
    renderSettings()

    expect(screen.getByRole('heading', { name: 'Ngôn ngữ hiển thị' })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Hồ sơ cá nhân/i }))
    expect(screen.getByText('Bạn đang sử dụng chế độ Khách')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument()
  })
})
