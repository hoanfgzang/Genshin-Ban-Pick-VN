import { createBrowserRouter } from 'react-router'
import { AppShell } from '@/components/layout/AppShell'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { AdminUsersPage } from '@/pages/AdminUsersPage'
import { FeedbackPage } from '@/pages/FeedbackPage'
import { HomePage } from '@/pages/HomePage'
import { LobbyPage } from '@/pages/LobbyPage'
import { LoginPage } from '@/pages/LoginPage'
import { MatchPage } from '@/pages/MatchPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { PlayersPage } from '@/pages/PlayersPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { PublicProfilePage } from '@/pages/PublicProfilePage'
import { RulesPage } from '@/pages/RulesPage'
import { SettingsPage } from '@/pages/SettingsPage'

export const routes = [
  { path: '/login', element: <LoginPage mode="login" /> },
  { path: '/register', element: <LoginPage mode="register" /> },
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'rules', element: <RulesPage /> },
      { path: 'lobby', element: <LobbyPage /> },
      { path: 'players', element: <PlayersPage /> },
      { path: 'players/:uid', element: <PublicProfilePage /> },
      { path: 'feedback', element: <FeedbackPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'match/:code', element: <MatchPage /> },
      { path: 'admin/users', element: <AdminUsersPage /> },
      {
        element: <ProtectedRoute />,
        children: [{ path: 'profile', element: <ProfilePage /> }],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
