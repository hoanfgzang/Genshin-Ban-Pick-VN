import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { useNotificationStore } from '@/features/notifications/notificationStore'
import { authService } from '@/services'
import { UserMenu } from './UserMenu'

describe('components/layout/UserMenu', () => {
  beforeEach(() => {
    useAuthStore.setState({
      status: 'ready',
      user: {
        id: 'u-1',
        uid: '801234567',
        displayName: 'FurinaPlayer',
        email: null,
        role: 'player',
        avatarUrl: '/characters/jean.png',
        isInventoryPublic: true,
        isGuest: false,
        createdAt: '2026-12-01T00:00:00Z',
      },
    })
  })

  it('mở dropdown tài khoản khi bấm Avatar và thực hiện đăng xuất sạch sẽ', async () => {
    const logoutSpy = vi.spyOn(authService, 'logout').mockResolvedValue()
    useNotificationStore.setState({ unreadCount: 2 })

    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/lobby']}>
        <Routes>
          <Route path="/lobby" element={<UserMenu />} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>,
    )

    const trigger = screen.getByRole('button', { name: /FurinaPlayer/i })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menuitem', { name: 'Kho & Hồ sơ của tôi' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Đổi ảnh đại diện' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Tìm người chơi' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Cài đặt' })).toBeInTheDocument()

    await user.click(screen.getByRole('menuitem', { name: 'Đăng xuất' }))

    expect(logoutSpy).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().user).toBeNull()
    expect(useNotificationStore.getState().unreadCount).toBe(0)
    expect(screen.getByText('Login Page')).toBeInTheDocument()
    logoutSpy.mockRestore()
  })

  it('điều hướng tới trang /settings khi chọn mục Cài đặt trong menu tài khoản', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/lobby']}>
        <Routes>
          <Route path="/lobby" element={<UserMenu />} />
          <Route path="/settings" element={<div>Settings Page</div>} />
        </Routes>
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: /FurinaPlayer/i }))
    await user.click(screen.getByRole('menuitem', { name: 'Cài đặt' }))

    expect(screen.getByText('Settings Page')).toBeInTheDocument()
  })
})
