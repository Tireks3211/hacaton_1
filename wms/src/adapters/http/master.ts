import type { Result } from '../../api/types'
import type { CatalogPort, StockPort, WarehousePort } from '../../features/ports'

/**
 * HTTP-адаптеры портов «Склад», «Товары», «Остатки» поверх FastAPI-бэкенда (backend/app/routers/{locations,products,stock}.py).
 * Контракт тот же, что у остальных команд склада: бизнес-ответ — HTTP 200 и { ok, data | error };
 * технические ошибки (401/403/5xx) превращаются в { ok: false, error }.
 *
 *   const m = createHttpMaster('/api', () => session.token)
 *   <SmartWarehouse adapters={{ data, ...m }} … />
 */
export function createHttpMaster(base: string | (() => string), token: () => string): { warehouse: WarehousePort; catalog: CatalogPort; stock: StockPort } {
  const call = async <T,>(method: string, path: string, body?: unknown): Promise<Result<T>> => {
    try {
      const apiBase = typeof base === 'function' ? base() : base
      const r = await fetch(apiBase + path, {
        method, body: body === undefined ? undefined : JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      })
      const j = await r.json().catch(() => null)
      if (r.ok && j && typeof j.ok === 'boolean') return j as Result<T>
      const detail = j?.detail
      return { ok: false, error: typeof detail === 'string' ? detail : r.status === 403 ? 'Недостаточно прав' : `Ошибка сервера (${r.status})` }
    } catch { return { ok: false, error: 'Сервер недоступен' } }
  }
  const enc = encodeURIComponent
  return {
    warehouse: {
      createCell: (i) => call('POST', '/warehouse/cells', i),
      createCells: (i) => call('POST', '/warehouse/cells/batch', i),
      updateCell: (id, p) => call('PATCH', `/warehouse/cells/${enc(id)}`, p),
      deleteCell: (id) => call('DELETE', `/warehouse/cells/${enc(id)}`),
    },
    catalog: {
      createProduct: (i) => call('POST', '/catalog/products', i),
      updateProduct: (id, p) => call('PATCH', `/catalog/products/${enc(id)}`, p),
      deleteProduct: (id) => call('DELETE', `/catalog/products/${enc(id)}`),
    },
    stock: {
      cell: (id) => call('GET', `/stock/cells/${enc(id)}`),
      product: (id) => call('GET', `/stock/products/${enc(id)}`),
    },
  }
}
