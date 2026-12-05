import type { WmsApi } from '../../api/types'
import { getToken } from '../../host/auth'
import { getApiBaseUrl, getWebSocketUrl } from '../../host/serverConfig'

async function req<T = any>(path: string, init?: RequestInit): Promise<T> {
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

const mapTask = (t: any): any => ({
  ...t,
  type: t.type === 'putaway' ? 'placement' : t.type,
})

export function createHttpData(): WmsApi {
  return {
    async snapshot() {
      const snap = await req<any>('/snapshot')
      return {
        ...snap,
        tasks: (snap.tasks ?? []).map(mapTask),
        operations: (snap.operations ?? []).map(mapTask),
      }
    },

    async createTask(input: any, operator: string) {
      try {
        const backendType = input.type === 'placement' ? 'putaway' : input.type
        const res = await req<any>('/tasks', {
          method: 'POST',
          body: JSON.stringify({ ...input, type: backendType, operator }),
        })
        if (res && typeof res === 'object' && 'ok' in res) {
          return res.ok ? { ...res, data: mapTask(res.data) } : res
        }
        return { ok: true, data: mapTask(res) }
      } catch (e: any) {
        return { ok: false, error: e?.message || 'Ошибка создания задания' }
      }
    },

    async startTask(id: number) {
      try {
        const res = await req<any>(`/tasks/${id}/start`, { method: 'POST' })
        if (res && typeof res === 'object' && 'ok' in res) {
          return res.ok ? { ...res, data: mapTask(res.data) } : res
        }
        return { ok: true, data: mapTask(res) }
      } catch (e: any) {
        return { ok: false, error: e?.message || 'Ошибка запуска задания' }
      }
    },

    scan: (code: string, expectedProductId?: string) =>
      req<any>('/scan', {
        method: 'POST',
        body: JSON.stringify({ code, expectedProductId }),
      }),

    async confirmTask(id: number, payload: { qty: number; code: string; operator: string }) {
      try {
        const res = await req<any>(`/tasks/${id}/confirm`, {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        if (res && typeof res === 'object' && 'ok' in res) {
          return res.ok ? { ...res, data: mapTask(res.data) } : res
        }
        return { ok: true, data: mapTask(res) }
      } catch (e: any) {
        return { ok: false, error: e?.message || 'Ошибка подтверждения задания' }
      }
    },

    resetDemo: async () => {
      await req('/reset', { method: 'POST' })
    },

    subscribe(onChange) {
      const timer = window.setInterval(onChange, 2500)
      let ws: WebSocket | null = null
      try {
        ws = new WebSocket(getWebSocketUrl())
        ws.onopen = () => {
          const token = getToken()
          if (token) ws?.send(JSON.stringify({ type: 'auth', token }))
          else ws?.close()
        }
        ws.onmessage = () => onChange()
      } catch {
        /* fallback на polling */
      }
      return () => {
        window.clearInterval(timer)
        ws?.close()
      }
    },
  }
}
