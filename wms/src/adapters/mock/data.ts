import { LOCATIONS, PRODUCTS, STOCK } from '../../api/seed'
import type { NewTask, Operation, Result, ScanResult, Snapshot, StockRow, Task, WmsApi } from '../../api/types'

export const STORAGE_KEY = 'wms:state_v1'
type State = Snapshot & { nextTaskId: number; nextOpId: number }

const at = (h: number, m: number) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString() }

function seed(): State {
  const t = (id: number, type: Task['type'], productId: string, source: string | null, target: string | null, qty: number, status: Task['status'], title?: string, doneAt?: string): Task =>
    ({ id, type, productId, source, target, qty, status, createdAt: at(13, 40), assignedTo: 'keeper', title, doneAt, actualQty: doneAt ? qty : undefined })
  const o = (id: number, h: number, m: number, taskId: number, type: Operation['type'], productId: string, source: string | null, target: string | null, qty: number, status: Operation['status'] = 'done', message?: string): Operation =>
    ({ id, time: at(h, m), taskId, type, productId, source, target, qty, status, message, operator: 'keeper', idempotencyKey: `task-${taskId}` })
  return {
    version: 1, nextTaskId: 1043, nextOpId: 7,
    products: PRODUCTS, locations: LOCATIONS, stock: STOCK.map((r) => ({ ...r })),
    tasks: [
      t(1042, 'pick', 'P0002', 'A-1-3', null, 3, 'in_progress', 'Отбор заказа'),
      t(1041, 'placement', 'P0004', null, 'B-1-13', 10, 'waiting'),
      t(1040, 'move', 'P0006', 'A-1-5', 'B-1-14', 4, 'planned'),
      t(1039, 'pick', 'P0010', 'A-1-7', null, 2, 'done', 'Отбор заказа', at(14, 32)),
    ],
    operations: [
      o(6, 14, 32, 1039, 'pick', 'P0010', 'A-1-7', null, 2),
      o(5, 14, 31, 1038, 'move', 'P0018', 'A-1-11', 'A-1-12', 3),
      o(4, 14, 28, 1037, 'placement', 'P0036', null, 'A-1-20', 5),
      o(3, 14, 15, 1036, 'pick', 'P0014', 'A-1-9', null, 4),
      o(2, 14, 2, 1035, 'pick', 'P0020', 'A-1-12', null, 9, 'error', 'Недостаточно остатка в A-1-12: есть 4 шт., требуется 9 шт.'),
      o(1, 13, 50, 1034, 'placement', 'P0050', null, 'B-1-7', 12),
    ],
  }
}

const mem: { s?: State } = {}
function load(): State {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    if (raw) return JSON.parse(raw)
  } catch { /* повреждённое состояние — пересоздаём */ }
  if (typeof localStorage === 'undefined' && mem.s) return JSON.parse(JSON.stringify(mem.s))
  const s = seed(); save(s); return s
}
function save(s: State) {
  mem.s = s
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)) } catch { /* нет localStorage */ }
}
const delay = () => new Promise((r) => setTimeout(r, 60))
const err = (error: string): { ok: false; error: string } => ({ ok: false, error })

const qtyAt = (stock: StockRow[], pid: string, loc: string) => stock.find((r) => r.productId === pid && r.locationId === loc)?.qty ?? 0
const totalAt = (stock: StockRow[], loc: string) => stock.filter((r) => r.locationId === loc).reduce((a, r) => a + r.qty, 0)
const lotOf = (pid: string) => `LOT-${pid.slice(1)}`

function shortage(s: State, pid: string, loc: string, need: number): string | null {
  const have = qtyAt(s.stock, pid, loc)
  return have < need ? `Недостаточно остатка в ${loc}: есть ${have} шт., требуется ${need} шт.` : null
}

function scanIn(s: State, code: string, expectedProductId?: string): ScanResult {
  const c = code.trim().toUpperCase()
  const p = c ? s.products.find((x) => x.barcode === c || x.sku.toUpperCase() === c) : undefined
  if (!p) return { ok: false, kind: 'unknown', error: 'Код не найден' }
  if (expectedProductId && p.id !== expectedProductId) return { ok: false, kind: 'mismatch', error: `Другой товар (${p.sku})`, product: p }
  return { ok: true, product: p }
}

function logOp(s: State, t: Task, qty: number, status: Operation['status'], operator: string, message?: string) {
  s.operations.unshift({
    id: s.nextOpId++, time: new Date().toISOString(), taskId: t.id, type: t.type, productId: t.productId,
    source: t.source, target: t.target, qty, status, message, operator, idempotencyKey: `task-${t.id}`,
  })
}

export function createMockData(): WmsApi {
  return {
    async snapshot() {
      await delay()
      const { nextTaskId, nextOpId, ...snap } = load(); void nextTaskId; void nextOpId
      return snap
    },

    async createTask(input: NewTask, operator): Promise<Result<Task>> {
      await delay()
      const s = load()
      const { type, productId, qty } = input
      const source = type === 'placement' ? null : input.source ?? null
      const target = type === 'pick' ? null : input.target ?? null
      if (!Number.isInteger(qty) || qty <= 0) return err('Количество должно быть больше 0')
      if (!s.products.some((p) => p.id === productId)) return err('Выберите товар')
      const known = (id: string | null) => !!id && s.locations.some((l) => l.id === id)
      if (type !== 'placement' && !known(source)) return err('Укажите ячейку-источник (откуда)')
      if (type !== 'pick' && !known(target)) return err('Укажите ячейку назначения (куда)')
      if (type === 'move' && source === target) return err('Ячейки откуда и куда должны различаться')
      if (source) { const e = shortage(s, productId, source, qty); if (e) return err(e) }
      const task: Task = { id: s.nextTaskId++, type, productId, source, target, qty, status: 'waiting', createdAt: new Date().toISOString(), assignedTo: 'keeper' }
      s.tasks.unshift(task); s.version++; save(s)
      void operator
      return { ok: true, data: task }
    },

    async startTask(id): Promise<Result<Task>> {
      await delay()
      const s = load(); const t = s.tasks.find((x) => x.id === id)
      if (!t) return err('Задание не найдено')
      if (t.status === 'planned' || t.status === 'waiting') { t.status = 'in_progress'; s.version++; save(s) }
      return { ok: true, data: t }
    },

    async scan(code, expectedProductId) {
      await delay()
      return scanIn(load(), code, expectedProductId)
    },

    async confirmTask(id, { qty, code, operator }): Promise<Result<Task>> {
      await delay()
      const s = load(); const t = s.tasks.find((x) => x.id === id)
      if (!t) return err('Задание не найдено')
      if (t.status === 'done') return { ok: true, data: t, duplicate: true }

      const reject = (msg: string) => { logOp(s, t, qty, 'error', operator, msg); s.version++; save(s); return err(msg) }
      if (!Number.isInteger(qty) || qty <= 0) return reject('Количество должно быть больше 0')
      const sc = scanIn(s, code, t.productId)
      if (!sc.ok) return reject(sc.error)

      const stock = s.stock.map((r) => ({ ...r }))
      const bump = (loc: string, d: number) => {
        const row = stock.find((r) => r.productId === t.productId && r.locationId === loc)
        if (row) row.qty += d; else stock.push({ productId: t.productId, locationId: loc, qty: d, lot: lotOf(t.productId) })
      }
      if (t.source) {
        const e = shortage({ ...s, stock }, t.productId, t.source, qty)
        if (e) return reject(e)
        bump(t.source, -qty)
      }
      if (t.target) {
        const cap = s.locations.find((l) => l.id === t.target)!.capacity, used = totalAt(stock, t.target)
        if (used + qty > cap) return reject(`Ячейка ${t.target} переполнена: занято ${used} из ${cap}, добавляется ${qty}`)
        bump(t.target, qty)
      }
      s.stock = stock.filter((r) => r.qty > 0)
      t.status = 'done'; t.actualQty = qty; t.doneAt = new Date().toISOString()
      logOp(s, t, qty, 'done', operator)
      s.version++; save(s)
      return { ok: true, data: t }
    },

    async resetDemo() {
      const v = load().version; const n = seed(); n.version = v + 1; save(n)
    },

    subscribe(onChange) {
      const h = (e: StorageEvent) => { if (e.key === STORAGE_KEY) onChange() }
      window.addEventListener('storage', h)
      return () => window.removeEventListener('storage', h)
    },
  }
}

/** Internal shared state for the mock master-data ports and data port. */
export type MockState = State

export function readMockState(): MockState {
  return load()
}

export function updateMockState(change: (state: MockState) => void): void {
  const state = load()
  change(state)
  state.version++
  save(state)
}
