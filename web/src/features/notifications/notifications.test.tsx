import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NotificationBell } from '@/components/layout/NotificationBell'
import { useAuthStore } from '@/features/auth/authStore'
import { notificationService, type NotificationItem } from '@/services'
import { IncomingInvitePopup } from './IncomingInvitePopup'
import { useNotificationStore } from './notificationStore'

const SAMPLE_INVITE: NotificationItem = {
  id: 'notif-1',
  kind: 'match_invite',
  status: 'pending',
  isRead: false,
  sender: {
    userId: 'u-host',
    uid: '809999999',
    displayName: 'AbyssHost',
    avatarUrl: '/characters/jean.png',
  },
  matchCode: 'AB23CD',
  matchStatus: 'lobby',
  matchFormat: 'bo3',
  rulesetName: 'Luật Chuẩn Giải Đấu',
  createdAt: '2026-12-12T10:00:00Z',
  respondedAt: null,
}

describe('features/notifications', () => {
  beforeEach(() => {
    useNotificationStore.getState().reset()
    useAuthStore.setState({
      status: 'ready',
      user: {
        id: 'u-guest',
        uid: '801111111',
        displayName: 'InvitedUser',
        email: null,
        role: 'player',
        isGuest: false,
        createdAt: '2026-12-01T00:00:00Z',
      },
    })
  })

  it('hiển thị badge Chuông thông báo + Popup lời mời realtime và điều hướng vào phòng khi chấp nhận', async () => {
    useNotificationStore.getState().pushIncoming(SAMPLE_INVITE, true)

    const respondSpy = vi
      .spyOn(notificationService, 'respondInvite')
      .mockResolvedValue({ ...SAMPLE_INVITE, status: 'accepted', isRead: true })

    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="/"
            element={
              <div>
                <NotificationBell />
                <IncomingInvitePopup />
              </div>
            }
          />
          <Route path="/match/:code" element={<div>Entered Match Room</div>} />
        </Routes>
      </MemoryRouter>,
    )

    // Badge số 1 trên chuông thông báo
    const bellBtn = screen.getByRole('button', { name: 'Thông báo lời mời' })
    expect(bellBtn).toHaveTextContent('1')

    // Popup realtime hiển thị tên người mời & mã phòng
    expect(screen.getByRole('alertdialog', { name: 'Lời mời thi đấu mới!' })).toBeInTheDocument()
    expect(screen.getByText(/AbyssHost mời bạn vào phòng AB23CD/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Vào phòng' }))

    expect(respondSpy).toHaveBeenCalledWith('notif-1', 'accept')
    expect(useNotificationStore.getState().unreadCount).toBe(0)
    expect(useNotificationStore.getState().activePopupInvite).toBeNull()
    expect(screen.getByText('Entered Match Room')).toBeInTheDocument()

    respondSpy.mockRestore()
  })
})
