import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/authStore'
import { matchService } from '@/services'
import { useActiveMatchRedirect } from './useActiveMatchRedirect'

function TestHarness() {
  const banner = useActiveMatchRedirect()
  return <div>{banner ? `BANNER:${banner.code}` : 'NO_BANNER'}</div>
}

describe('features/match/useActiveMatchRedirect', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    useAuthStore.setState({ user: null, status: 'ready' })
  })

  it('redirects immediately to /match/:code when player is disconnected from active match', async () => {
    useAuthStore.setState({
      status: 'ready',
      user: {
        id: 'u1',
        uid: '800000001',
        displayName: 'Player One',
        email: null,
        role: 'player',
        isGuest: false,
        createdAt: '2026-12-29T00:00:00Z',
      },
    })
    vi.spyOn(matchService, 'getActiveMatch').mockResolvedValue({
      code: 'ABC123',
      format: '3v3',
      status: 'drafting',
      paused: true,
      rulesetName: 'Standard',
      isConnected: false,
    })

    render(
      <MemoryRouter initialEntries={['/lobby']}>
        <Routes>
          <Route path="/lobby" element={<TestHarness />} />
          <Route path="/match/:code" element={<div>MATCH_PAGE_ABC123</div>} />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('MATCH_PAGE_ABC123')).toBeInTheDocument()
    })
  })

  it('shows non-blocking banner instead of redirecting when already connected in another tab', async () => {
    useAuthStore.setState({
      status: 'ready',
      user: {
        id: 'u1',
        uid: '800000001',
        displayName: 'Player One',
        email: null,
        role: 'player',
        isGuest: false,
        createdAt: '2026-12-29T00:00:00Z',
      },
    })
    vi.spyOn(matchService, 'getActiveMatch').mockResolvedValue({
      code: 'XYZ789',
      format: 'bo1',
      status: 'weapon_phase',
      paused: false,
      rulesetName: 'Standard',
      isConnected: true,
    })

    render(
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<TestHarness />} />
          <Route path="/match/:code" element={<div>MATCH_PAGE_XYZ789</div>} />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('BANNER:XYZ789')).toBeInTheDocument()
    })
  })
})
