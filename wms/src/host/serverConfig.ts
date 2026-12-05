const STORAGE_KEY = 'wms:server_url'
const DEFAULT_PORT = '8000'

function normalize(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

/**
 * API endpoint shared by browser, Electron and Capacitor clients.
 * Priority: saved server address -> VITE_API_URL -> current host -> documented LAN default.
 */
export function getApiBaseUrl(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) return normalize(saved)
  } catch {
    // localStorage may be unavailable in restricted contexts.
  }

  const configured = import.meta.env.VITE_API_URL
  if (configured) return normalize(configured)

  if (typeof window !== 'undefined' && window.location.hostname && window.location.protocol !== 'file:') {
    return `http://${window.location.hostname}:${DEFAULT_PORT}`
  }

  return `http://192.168.50.10:${DEFAULT_PORT}`
}

export function setApiBaseUrl(value: string): void {
  const normalized = normalize(value)
  if (!/^https?:\/\//i.test(normalized)) {
    throw new Error('Адрес сервера должен начинаться с http:// или https://')
  }
  try {
    localStorage.setItem(STORAGE_KEY, normalized)
  } catch {
    throw new Error('Не удалось сохранить адрес сервера на этом устройстве')
  }
}

export function getWebSocketUrl(): string {
  return getApiBaseUrl().replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:') + '/ws'
}
