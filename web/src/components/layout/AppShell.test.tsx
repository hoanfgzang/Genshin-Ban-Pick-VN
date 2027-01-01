import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { usePreferencesStore } from '@/features/settings/preferencesStore'
import { useI18nStore } from '@/i18n'
import { AppShell } from './AppShell'

function renderShell(initialEntries: string[] = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<div>Home Content</div>} />
          <Route path="/profile" element={<div>Profile Content</div>} />
          <Route path="/rules" element={<div>Rules Content</div>} />
          <Route path="/lobby" element={<div>Lobby Content</div>} />
          <Route path="/feedback" element={<div>Feedback Content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('components/layout/AppShell', () => {
  beforeEach(() => {
    useI18nStore.getState().setLocale('vi')
    usePreferencesStore.getState().resetPreferences()
  })

  afterEach(() => {
    useI18nStore.getState().setLocale('vi')
    usePreferencesStore.getState().resetPreferences()
  })

  it('trên thiết bị di động dùng nút logo menu bên trái để mở thanh bên và đóng khi chuyển trang', async () => {
    const user = userEvent.setup()
    renderShell(['/'])

    // Không còn nút chữ "Tất cả tab"
    expect(screen.queryByRole('button', { name: /Tất cả tab/i })).not.toBeInTheDocument()

    const menuBtn = screen.getByRole('button', { name: 'Mở menu điều hướng' })
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('navigation', { name: 'Tất cả tab điều hướng' })).not.toBeInTheDocument()

    await user.click(menuBtn)

    expect(menuBtn).toHaveAttribute('aria-expanded', 'true')
    const drawerNav = screen.getByRole('navigation', { name: 'Tất cả tab điều hướng' })
    expect(within(drawerNav).getByRole('link', { name: 'Trang chủ' })).toBeInTheDocument()
    expect(within(drawerNav).getByRole('link', { name: 'Kho nhân vật' })).toBeInTheDocument()
    expect(within(drawerNav).getByRole('link', { name: 'Bộ luật' })).toBeInTheDocument()
    expect(within(drawerNav).getByRole('link', { name: 'Tạo trận' })).toBeInTheDocument()
    expect(within(drawerNav).getByRole('link', { name: 'Góp ý' })).toBeInTheDocument()

    await user.click(within(drawerNav).getByRole('link', { name: 'Bộ luật' }))

    expect(screen.getByText('Rules Content')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Tất cả tab điều hướng' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mở menu điều hướng' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })

  it('đóng thanh menu bên trái di động khi nhấn phím Escape', async () => {
    const user = userEvent.setup()
    renderShell(['/lobby'])

    const menuBtn = screen.getByRole('button', { name: 'Mở menu điều hướng' })
    await user.click(menuBtn)
    expect(screen.getByRole('navigation', { name: 'Tất cả tab điều hướng' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('navigation', { name: 'Tất cả tab điều hướng' })).not.toBeInTheDocument()
  })

  it('chuyển ngôn ngữ VI -> EN -> KO qua LanguageSwitcher trong menu bên trái và không hiện nút ngôn ngữ rời trên Header máy tính', async () => {
    const user = userEvent.setup()
    renderShell(['/'])

    // Không còn nút chọn ngôn ngữ dropdown trên Header desktop
    expect(
      screen.queryByRole('button', { name: 'Chọn ngôn ngữ hiển thị' }),
    ).not.toBeInTheDocument()

    // Chuyển ngôn ngữ qua LanguageSwitcher dạng segmented trong drawer mobile
    await user.click(screen.getByRole('button', { name: 'Mở menu điều hướng' }))
    await user.click(screen.getByRole('button', { name: 'English' }))

    expect(document.documentElement.lang).toBe('en')
    const mainNavEn = screen.getByRole('navigation', { name: 'Main navigation' })
    expect(within(mainNavEn).getByRole('link', { name: 'Home' })).toBeInTheDocument()
    expect(within(mainNavEn).getByRole('link', { name: 'Roster' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '한국어' }))

    expect(document.documentElement.lang).toBe('ko')
    const mainNavKo = screen.getByRole('navigation', { name: '주 메뉴' })
    expect(within(mainNavKo).getByRole('link', { name: '홈' })).toBeInTheDocument()
    expect(within(mainNavKo).getByRole('link', { name: '캐릭터 보관함' })).toBeInTheDocument()
  })

  it('ẩn Header gọn và sổ xuống thanh kết nối đầy đủ logo + tên khi di chuột vào icon Desktop', async () => {
    const user = userEvent.setup()
    renderShell(['/'])

    const mainNav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
    const compactBar = mainNav.closest('.mx-auto.h-14') as HTMLElement
    expect(compactBar).not.toHaveAttribute('aria-hidden', 'true')

    const dropPanel = screen.getByLabelText('Thanh điều hướng mở rộng')
    expect(dropPanel).toHaveAttribute('aria-hidden', 'true')

    // Di chuột vào thanh icon -> ẩn header gọn, hiện màn sổ xuống nối logo -> nút bấm
    await user.hover(mainNav)
    expect(dropPanel).toHaveAttribute('aria-hidden', 'false')
    expect(compactBar).toHaveAttribute('aria-hidden', 'true')
    expect(within(dropPanel).getByText('Genshin Ban/Pick VN')).toBeInTheDocument()
    expect(within(dropPanel).getByRole('link', { name: 'Kho nhân vật' })).toBeInTheDocument()
    expect(within(dropPanel).getByRole('button', { name: 'Thông báo' })).toBeInTheDocument()

    // Bấm Thông báo trong menu xổ xuống -> đóng menu & mở dialog Thông báo
    await user.click(within(dropPanel).getByRole('button', { name: 'Thông báo' }))
    expect(dropPanel).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('dialog', { name: 'Thông báo' })).toBeInTheDocument()
    await user.keyboard('{Escape}')

    // Rời chuột -> thu gọn và hiện lại header gọn
    await user.hover(mainNav)
    await user.unhover(mainNav)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 220))
    })
    expect(dropPanel).toHaveAttribute('aria-hidden', 'true')
    expect(compactBar).not.toHaveAttribute('aria-hidden', 'true')

    // Mở lại rồi bấm chuyển trang -> đóng ngay
    await user.hover(mainNav)
    await user.click(within(dropPanel).getByRole('link', { name: 'Bộ luật' }))
    expect(screen.getByText('Rules Content')).toBeInTheDocument()
    expect(dropPanel).toHaveAttribute('aria-hidden', 'true')
  })

  it('hỗ trợ chế độ Header expanded luôn hiển thị tên trực tiếp không cần khay sổ xuống', () => {
    usePreferencesStore.getState().setPreference('headerDisplayMode', 'expanded')
    renderShell(['/'])

    const mainNav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
    expect(within(mainNav).getByText('Trang chủ')).toBeInTheDocument()
    expect(within(mainNav).getByText('Bộ luật')).toBeInTheDocument()
    expect(screen.queryByLabelText('Thanh điều hướng mở rộng')).not.toBeInTheDocument()
  })
})
