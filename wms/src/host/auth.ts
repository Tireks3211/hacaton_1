import type { Role, User } from '../module'
import { getApiBaseUrl } from './serverConfig'
const USER_KEY = 'wms:user_v1'
export const TOKEN_KEY = 'wms:token_v1'

const VALID_ROLES: Role[] = ['admin', 'operator', 'keeper']

function parseRole(raw: unknown): Role | null {
  const mapped = raw === 'storekeeper' ? 'keeper' : raw
  return VALID_ROLES.includes(mapped as Role) ? (mapped as Role) : null
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export const hostAuth = {
  restore(): User | null {
    try {
      const raw = localStorage.getItem(USER_KEY)
      const token = localStorage.getItem(TOKEN_KEY)
      if (!raw || !token) return null
      const parsed = JSON.parse(raw)
      const role = parseRole(parsed.role)
      if (!role) {
        this.logout()
        return null
      }
      return { ...parsed, role }
    } catch {
      this.logout()
      return null
    }
  },

  async login(login: string, password: string): Promise<User> {
    if (!login.trim() || !password) {
      throw new Error('Введите логин и пароль')
    }

    const res = await fetch(`${getApiBaseUrl()}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: login.trim(), password }),
    })

    if (!res.ok) {
      let msg = 'Неверный логин или пароль'
      try {
        const err = await res.json()
        if (err.detail) msg = err.detail
      } catch {
        /* ignore */
      }
      throw new Error(msg)
    }

    const data = await res.json()
    const role = parseRole(data.role)
    if (!role) {
      throw new Error('Ошибка авторизации: недопустимая роль пользователя')
    }

    const token: string = data.access_token
    const user: User = {
      login: data.login,
      name: data.full_name || data.name || data.login,
      role,
    }

    localStorage.setItem(TOKEN_KEY, token)
    localStorage.setItem(USER_KEY, JSON.stringify(user))
    return user
  },

  logout() {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
  },

  async changePassword(_login: string, oldPassword: string, newPassword: string): Promise<string | null> {
    const token = getToken()
    const res = await fetch(`${getApiBaseUrl()}/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      return err.detail || 'Не удалось сменить пароль'
    }
    return null
  },
}
