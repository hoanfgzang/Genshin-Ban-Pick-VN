import { fakeLatency, readJSON, removeKey, writeJSON } from '@/lib/storage'
import { ServiceError, type AuthService, type User } from '../types'

/**
 * ⚠️ CHỈ ĐỂ DEMO/TEST CỤC BỘ. Backend thật nằm ở `services/http`.
 */
interface StoredUser extends User {
  passwordHash: string
}

const USERS_KEY = 'users'
const SESSION_KEY = 'session'
const GUEST_ID = 'guest'

const GUEST_USER: User = {
  id: GUEST_ID,
  uid: '000000000',
  displayName: 'Khách',
  email: null,
  role: 'guest',
  isGuest: true,
  createdAt: new Date(0).toISOString(),
}

async function hash(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

const loadUsers = () => readJSON<Record<string, StoredUser>>(USERS_KEY, {})
const saveUsers = (users: Record<string, StoredUser>) => writeJSON(USERS_KEY, users)

function toPublic({ passwordHash: _ignored, ...user }: StoredUser): User {
  void _ignored
  return user
}

function setSession(userId: string, remember: boolean) {
  removeKey(SESSION_KEY, 'local')
  removeKey(SESSION_KEY, 'session')
  writeJSON(SESSION_KEY, userId, remember ? 'local' : 'session')
}

export const mockAuthService: AuthService = {
  async getConfig() {
    return { requireEmail: false }
  },

  async login({ uid, password, remember }) {
    await fakeLatency()
    const user = loadUsers()[uid.trim()]
    if (!user || user.passwordHash !== (await hash(password))) {
      throw new ServiceError('INVALID_CREDENTIALS', 'Sai UID hoặc mật khẩu.')
    }
    setSession(user.id, remember)
    return toPublic(user)
  },

  async register({ uid, displayName, email, password }) {
    await fakeLatency()
    const users = loadUsers()
    const key = uid.trim()
    if (users[key]) {
      throw new ServiceError('UID_TAKEN', 'UID này đã được đăng ký.')
    }
    const normalizedEmail = email?.trim() ? email.trim().toLowerCase() : null
    if (normalizedEmail && Object.values(users).some((u) => u.email === normalizedEmail)) {
      throw new ServiceError('EMAIL_TAKEN', 'Email đã được sử dụng.')
    }
    const user: StoredUser = {
      id: crypto.randomUUID(),
      uid: key,
      displayName: displayName.trim(),
      email: normalizedEmail,
      role: 'player',
      avatarUrl: null,
      isInventoryPublic: true,
      isGuest: false,
      createdAt: new Date().toISOString(),
      passwordHash: await hash(password),
    }
    saveUsers({ ...users, [key]: user })
    setSession(user.id, true)
    return toPublic(user)
  },

  async loginAsGuest() {
    await fakeLatency(150)
    setSession(GUEST_ID, true)
    return GUEST_USER
  },

  async logout() {
    removeKey(SESSION_KEY, 'local')
    removeKey(SESSION_KEY, 'session')
  },

  async getCurrentUser() {
    const id =
      readJSON<string | null>(SESSION_KEY, null, 'session') ??
      readJSON<string | null>(SESSION_KEY, null, 'local')
    if (!id) return null
    if (id === GUEST_ID) return GUEST_USER
    const user = Object.values(loadUsers()).find((u) => u.id === id)
    return user ? toPublic(user) : null
  },

  async updateProfile(input) {
    await fakeLatency(100)
    const id =
      readJSON<string | null>(SESSION_KEY, null, 'session') ??
      readJSON<string | null>(SESSION_KEY, null, 'local')
    if (!id || id === GUEST_ID) {
      throw new ServiceError('UNAUTHORIZED', 'Vui lòng đăng nhập để cập nhật hồ sơ.')
    }
    const users = loadUsers()
    const target = Object.values(users).find((u) => u.id === id)
    if (!target) {
      throw new ServiceError('UNAUTHORIZED', 'Tài khoản không tồn tại.')
    }
    const nextUser: StoredUser = { ...target }
    if ('displayName' in input && input.displayName !== undefined) {
      const trimmed = input.displayName.trim()
      if (trimmed.length < 2) {
        throw new ServiceError(
          'DISPLAY_NAME_REQUIRED',
          'Tên hiển thị không được để trống.',
          'error.auth.displayNameRequired',
        )
      }
      nextUser.displayName = trimmed
    }
    if ('email' in input) {
      const normalizedEmail = input.email?.trim() ? input.email.trim().toLowerCase() : null
      if (
        normalizedEmail &&
        Object.values(users).some((u) => u.id !== target.id && u.email === normalizedEmail)
      ) {
        throw new ServiceError('EMAIL_TAKEN', 'Email đã được sử dụng.', 'error.auth.emailTaken')
      }
      nextUser.email = normalizedEmail
    }
    if ('avatar' in input) {
      if (!input.avatar) {
        nextUser.avatarUrl = null
      } else if (input.avatar.startsWith('char:')) {
        nextUser.avatarUrl = `/characters/${input.avatar.slice(5)}.png`
      } else {
        nextUser.avatarUrl = input.avatar
      }
    }
    if (typeof input.isInventoryPublic === 'boolean') {
      nextUser.isInventoryPublic = input.isInventoryPublic
    }
    saveUsers({ ...users, [nextUser.uid]: nextUser })
    return toPublic(nextUser)
  },

  async changePassword({ currentPassword, newPassword }) {
    await fakeLatency(100)
    const id =
      readJSON<string | null>(SESSION_KEY, null, 'session') ??
      readJSON<string | null>(SESSION_KEY, null, 'local')
    if (!id || id === GUEST_ID) {
      throw new ServiceError('UNAUTHORIZED', 'Vui lòng đăng nhập để đổi mật khẩu.')
    }
    const users = loadUsers()
    const target = Object.values(users).find((u) => u.id === id)
    if (!target) {
      throw new ServiceError('UNAUTHORIZED', 'Tài khoản không tồn tại.')
    }
    const currentHash = await hash(currentPassword)
    if (target.passwordHash !== currentHash) {
      throw new ServiceError(
        'INVALID_CURRENT_PASSWORD',
        'Mật khẩu hiện tại không đúng.',
        'error.auth.invalidCurrentPassword',
      )
    }
    const nextHash = await hash(newPassword)
    if (target.passwordHash === nextHash) {
      throw new ServiceError(
        'PASSWORD_UNCHANGED',
        'Mật khẩu mới không được trùng với mật khẩu hiện tại.',
        'error.auth.passwordUnchanged',
      )
    }
    saveUsers({ ...users, [target.uid]: { ...target, passwordHash: nextHash } })
  },
}
