import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { TeamChatMessage } from '@/services'
import { TeamChatPanel } from './TeamChatPanel'

function makeMsg(id: string, content: string, memberIdx = 0): TeamChatMessage {
  return {
    id,
    side: 'blue',
    senderUserId: `u-${memberIdx}`,
    senderName: `Blue P${memberIdx + 1}`,
    senderMemberIndex: memberIdx,
    content,
    createdAt: '2026-12-27T05:00:00Z',
  }
}

describe('features/match/TeamChatPanel', () => {
  it('hiển thị số tin chưa đọc khi thu gọn, mở khung chat và gửi tin mới', () => {
    const onSend = vi.fn()
    const initial = [makeMsg('m1', 'Ban Neuvillette nhé', 1)]
    const { container, rerender } = render(
      <TeamChatPanel
        side="blue"
        currentUserId="u-0"
        messages={initial}
        onSend={onSend}
      />,
    )

    // Đang thu gọn -> có badge 1 tin chưa đọc
    expect(container.querySelector('[data-team-chat-unread]')?.textContent).toBe('1')

    // Mở khung chat -> thấy tin nhắn & hết badge chưa đọc
    const toggleBtn = screen.getByRole('button', { name: /chat/i })
    fireEvent.click(toggleBtn)
    expect(screen.getByText('Ban Neuvillette nhé')).toBeTruthy()
    expect(container.querySelector('[data-team-chat-unread]')).toBeNull()

    // Nhập và gửi tin nhắn
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: '  Ok pick Furina  ' } })
    fireEvent.submit(input.closest('form')!)
    expect(onSend).toHaveBeenCalledWith('Ok pick Furina')
    expect((input as HTMLInputElement).value).toBe('')

    // Đóng khung chat và nhận thêm 1 tin mới -> badge = 1
    fireEvent.click(toggleBtn)
    rerender(
      <TeamChatPanel
        side="blue"
        currentUserId="u-0"
        messages={[...initial, makeMsg('m2', 'Ok', 0), makeMsg('m3', 'Chốt luôn', 2)]}
        onSend={onSend}
      />,
    )
    expect(container.querySelector('[data-team-chat-unread]')?.textContent).toBe('2')
  })
})
