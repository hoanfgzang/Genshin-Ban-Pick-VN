import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { feedbackService, type FeedbackAdminItem, type User } from '@/services'
import { FeedbackPage } from './FeedbackPage'

const GUEST_USER: User = {
  id: 'guest',
  uid: '000000000',
  displayName: 'Khách',
  email: null,
  role: 'guest',
  isGuest: true,
  createdAt: '2026-11-29T00:00:00Z',
}

const PLAYER_USER: User = {
  id: 'u-player-1',
  uid: '801234567',
  displayName: 'Nhà Lữ Hành',
  email: null,
  role: 'player',
  isGuest: false,
  createdAt: '2026-11-29T00:00:00Z',
}

const REGULAR_ADMIN_USER: User = {
  id: 'u-mod-1',
  uid: '809999999',
  displayName: 'Admin Giải Đấu',
  email: null,
  role: 'admin',
  isSuperAdmin: false,
  isGuest: false,
  createdAt: '2026-11-29T00:00:00Z',
}

const ROOT_ADMIN_USER: User = {
  id: 'u-admin-1',
  uid: '100000000',
  displayName: 'Chủ Hệ Thống',
  email: null,
  role: 'admin',
  isSuperAdmin: true,
  isGuest: false,
  createdAt: '2026-11-29T00:00:00Z',
}

function renderFeedbackPage() {
  return render(
    <MemoryRouter initialEntries={['/feedback']}>
      <FeedbackPage />
    </MemoryRouter>,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  useAuthStore.setState({ user: null, status: 'idle' })
})

describe('pages/FeedbackPage', () => {
  it('chặn người chưa đăng nhập và chế độ Khách, hiển thị nút chuyển tới đăng nhập/đăng ký', () => {
    const listSpy = vi.spyOn(feedbackService, 'list')

    useAuthStore.setState({ user: null, status: 'ready' })
    const { unmount } = renderFeedbackPage()
    expect(screen.getByText('Yêu cầu tài khoản đã đăng ký')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Đăng nhập ngay' })).toHaveAttribute(
      'href',
      '/login?redirect=/feedback',
    )
    expect(screen.queryByLabelText('Tiêu đề ngắn')).not.toBeInTheDocument()
    unmount()

    useAuthStore.setState({ user: GUEST_USER, status: 'ready' })
    renderFeedbackPage()
    expect(screen.getByText('Yêu cầu tài khoản đã đăng ký')).toBeInTheDocument()
    expect(screen.queryByLabelText('Tiêu đề ngắn')).not.toBeInTheDocument()
    expect(listSpy).not.toHaveBeenCalled()
  })

  it('cho phép Player và Admin thường gửi góp ý nhưng không hiển thị bảng quản lý', async () => {
    const user = userEvent.setup()
    const listSpy = vi.spyOn(feedbackService, 'list')
    const submitSpy = vi.spyOn(feedbackService, 'submit').mockResolvedValue({
      id: 'fb-1',
      createdAt: '2026-11-29T07:30:00Z',
    })

    // Admin thường (isSuperAdmin = false) chỉ thấy form gửi góp ý, không thấy bảng quản lý
    useAuthStore.setState({ user: REGULAR_ADMIN_USER, status: 'ready' })
    const { unmount } = renderFeedbackPage()
    expect(listSpy).not.toHaveBeenCalled()
    expect(
      screen.queryByRole('radiogroup', { name: 'Chế độ trang góp ý của Chủ hệ thống' }),
    ).not.toBeInTheDocument()
    expect(screen.getByLabelText('Tiêu đề ngắn')).toBeInTheDocument()
    unmount()

    // Player gửi góp ý thành công
    useAuthStore.setState({ user: PLAYER_USER, status: 'ready' })
    renderFeedbackPage()

    expect(listSpy).not.toHaveBeenCalled()
    expect(
      screen.queryByRole('radiogroup', { name: 'Chế độ trang góp ý của Chủ hệ thống' }),
    ).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Tiêu đề ngắn'), 'Đề xuất cải tiến giao diện Draft')
    await user.type(
      screen.getByLabelText('Nội dung chi tiết'),
      'Mong hệ thống thêm hiệu ứng âm thanh khi đến lượt Pick của mình.',
    )
    await user.click(screen.getByRole('button', { name: 'Gửi góp ý' }))

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith({
        title: 'Đề xuất cải tiến giao diện Draft',
        content: 'Mong hệ thống thêm hiệu ứng âm thanh khi đến lượt Pick của mình.',
      })
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      /Máy chủ đã ghi nhận góp ý của bạn/i,
    )
    expect(screen.getByRole('button', { name: /Vui lòng đợi \d+s để gửi tiếp/i })).toBeDisabled()
  })

  it('chỉ hiển thị bảng quản lý cho Chủ hệ thống (Root Admin): xem danh sách, cập nhật trạng thái và xóa góp ý', async () => {
    const user = userEvent.setup()
    const mockItem: FeedbackAdminItem = {
      id: 'fb-100',
      userId: 'u-player-1',
      uid: '801234567',
      displayName: 'Nhà Lữ Hành',
      title: 'Thêm thống kê lịch sử đấu',
      content: 'Đề xuất lưu lại tỷ lệ thắng theo từng bộ luật thi đấu.',
      status: 'new',
      createdAt: '2026-11-29T07:00:00Z',
      updatedAt: '2026-11-29T07:00:00Z',
    }

    vi.spyOn(feedbackService, 'list').mockResolvedValue([mockItem])
    const updateSpy = vi.spyOn(feedbackService, 'updateStatus').mockResolvedValue({
      ...mockItem,
      status: 'acknowledged',
    })
    const removeSpy = vi.spyOn(feedbackService, 'remove').mockResolvedValue()

    useAuthStore.setState({ user: ROOT_ADMIN_USER, status: 'ready' })
    renderFeedbackPage()

    expect(await screen.findByText('Thêm thống kê lịch sử đấu')).toBeInTheDocument()
    expect(screen.getByText('UID 801234567')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ghi nhận góp ý' }))
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('fb-100', 'acknowledged')
    })
    expect(await screen.findByText('Đã ghi nhận')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Xóa' }))
    expect(await screen.findByText('Xác nhận xóa góp ý')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Xác nhận xóa' }))

    await waitFor(() => {
      expect(removeSpy).toHaveBeenCalledWith('fb-100')
    })
    expect(screen.queryByText('Thêm thống kê lịch sử đấu')).not.toBeInTheDocument()
  })
})
