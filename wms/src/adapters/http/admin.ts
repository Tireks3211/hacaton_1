import type { ImportPort, RequestsPort } from '../../module/ports'
import { getToken } from '../../host/auth'
import { getApiBaseUrl } from '../../host/serverConfig'

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken()
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
    ...init,
  })
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      const data = await res.json()
      if (data.detail) msg = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail)
    } catch {
      const text = await res.text()
      if (text) msg = text
    }
    throw new Error(msg)
  }
  return res.json()
}

export function createHttpRequests(): RequestsPort {
  return {
    async list(): Promise<any[]> {
      const rows = await req<any[]>('/requests')
      return rows.map((r) => {
        const createdAt = r.created_at || new Date().toISOString()
        const messages: any[] = []
        if (r.body) {
          messages.push({ from: 'user', text: r.body, time: createdAt })
        }
        if (r.admin_comment) {
          messages.push({ from: 'admin', text: r.admin_comment, time: r.resolved_at || createdAt })
        }
        const rawRole = r.author_role === 'storekeeper' ? 'keeper' : r.author_role
        const role = rawRole === 'admin' || rawRole === 'operator' || rawRole === 'keeper' ? rawRole : 'keeper'

        return {
          id: r.id,
          user: r.author_login || r.author_name || String(r.author_id ?? 'user'),
          role,
          subject: r.subject || 'Запрос',
          status: r.status === 'approved' || r.status === 'rejected' ? r.status : 'new',
          messages,
        }
      })
    },

    async send(_id: number, text: string): Promise<void> {
      await req('/requests', {
        method: 'POST',
        body: JSON.stringify({ subject: 'Запрос из системы', body: text }),
      })
    },

    async decide(id: number, status: any, text: string): Promise<void> {
      await req(`/requests/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ status, admin_comment: text }),
      })
    },
  }
}

export function createHttpImporter(): ImportPort {
  return {
    async importData(p) {
      const res = await req<any>('/admin/import', {
        method: 'POST',
        body: JSON.stringify(p),
      })
      if (res && typeof res === 'object' && 'ok' in res) {
        if (!res.ok) throw new Error(res.error || 'Ошибка импорта')
        return res.data
      }
      return res
    },
  }
}
