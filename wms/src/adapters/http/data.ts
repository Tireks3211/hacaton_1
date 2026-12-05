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
      let disposed = false
      let ws: WebSocket | null = null
      let pollTimer: number | undefined
      let reconnectTimer: number | undefined
      let reconnectDelay = 1000

      const startPolling = () => {
        if (pollTimer === undefined && !disposed) {
          pollTimer = window.setInterval(onChange, 2500)
        }
      }
      const stopPolling = () => {
        if (pollTimer !== undefined) {
          window.clearInterval(pollTimer)
          pollTimer = undefined
        }
      }
      const scheduleReconnect = () => {
        if (disposed || reconnectTimer !== undefined) return
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = undefined
          connect()
        }, reconnectDelay)
        reconnectDelay = Math.min(reconnectDelay * 2, 30000)
      }
      const connect = () => {
        if (disposed) return
        const token = getToken()
        if (!token) {
          startPolling()
          return
        }
        try {
          ws = new WebSocket(getWebSocketUrl())
          ws.onopen = () => {
            if (!token) {
              ws?.close()
              return
            }
            ws?.send(JSON.stringify({ type: 'auth', token }))
          }
          ws.onmessage = (event) => {
            try {
              const message = JSON.parse(String(event.data))
              if (message.type === 'ready') {
                reconnectDelay = 1000
                stopPolling()
              } else {
                onChange()
              }
            } catch {
              onChange()
            }
          }
          ws.onclose = () => {
            ws = null
            startPolling()
            scheduleReconnect()
          }
          ws.onerror = () => ws?.close()
        } catch {
          startPolling()
          scheduleReconnect()
        }
      }

      startPolling()
      connect()
      return () => {
        disposed = true
        stopPolling()
        if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer)
        ws?.close()
        ws = null
      }
    },
  }
}
  }
}
