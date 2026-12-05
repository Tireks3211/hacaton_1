import type { Product, Location } from '../../api/types'
import type { Result } from '../../api/types'
import type { WarehousePort, CatalogPort, StockPort, CellInput, CellBatchInput, CellPatch, ProductInput, ProductPatch } from '../../features/ports'
import { readMockState, updateMockState } from './data'
import { checkCell, checkCellPatch, planBatch, cellDeleteBlockers } from '../../features/warehouse/rules'
import { checkProduct, nextProductId, productDeleteBlockers } from '../../features/catalog/rules'
import { createWarehouseService } from '../../features/warehouse/service'
import { createCatalogService } from '../../features/catalog/service'
import { createStockService } from '../../features/stock/service'

const fail = <T,>(error: string): Result<T> => ({ ok: false, error })
const ok = <T,>(data: T): Result<T> => ({ ok: true, data })

function getState() {
  const s = readMockState()
  return { products: s.products, locations: s.locations, stock: s.stock, tasks: s.tasks, operations: s.operations }
}

export function createMockWarehouse(): WarehousePort {
  return {
    async createCell(input: CellInput) {
      const s = getState()
      const checked = checkCell(input, s.locations)
      if (!checked.value) return fail(Object.values(checked.errors)[0] || 'Некорректные данные ячейки')
      let created!: Location
      updateMockState((state) => {
        created = { ...checked.value! }
        state.locations.push(created)
      })
      return ok(created)
    },

    async createCells(input: CellBatchInput) {
      const s = getState()
      const plan = planBatch(input, s.locations)
      if (Object.keys(plan.errors).length) return fail(Object.values(plan.errors)[0])
      updateMockState((state) => {
        for (const id of plan.create) {
          state.locations.push({
            id, zone: plan.zone!, aisle: input.aisle, rack: Number(id.split('-')[2]),
            level: plan.level!, capacity: input.capacity, type: input.type,
          })
        }
      })
      return ok({ created: plan.create, skipped: plan.skipped })
    },

    async updateCell(id: string, patch: CellPatch) {
      const s = getState()
      const cell = s.locations.find((x) => x.id === id)
      if (!cell) return fail('Ячейка не найдена')
      const used = s.stock.filter((x) => x.locationId === id).reduce((a, x) => a + x.qty, 0)
      const errors = checkCellPatch(patch, used)
      if (Object.keys(errors).length) return fail(Object.values(errors)[0])
      let updated!: Location
      updateMockState((state) => {
        const target = state.locations.find((x) => x.id === id)!
        Object.assign(target, patch)
        updated = { ...target }
      })
      return ok(updated)
    },

    async deleteCell(id: string) {
      const s = getState()
      const cell = s.locations.find((x) => x.id === id)
      if (!cell) return fail('Ячейка не найдена')
      const blockers = cellDeleteBlockers(id, s)
      if (blockers.length) return fail(blockers.join('; '))
      updateMockState((state) => { state.locations = state.locations.filter((x) => x.id !== id) })
      return ok(undefined)
    },
  }
}

export function createMockCatalog(): CatalogPort {
  return {
    async createProduct(input: ProductInput) {
      const s = getState()
      const id = nextProductId(s.products)
      const checked = checkProduct(input, s.products, undefined, id)
      if (!checked.value) return fail(Object.values(checked.errors)[0] || 'Некорректные данные товара')
      let created!: Product
      updateMockState((state) => {
        created = { id, ...checked.value! }
        state.products.push(created)
      })
      return ok(created)
    },

    async updateProduct(id: string, patch: ProductPatch) {
      const s = getState()
      const product = s.products.find((x) => x.id === id)
      if (!product) return fail('Товар не найден')
      const checked = checkProduct({ ...product, ...patch }, s.products, product, id)
      if (!checked.value) return fail(Object.values(checked.errors)[0] || 'Некорректные данные товара')
      let updated!: Product
      updateMockState((state) => {
        const target = state.products.find((x) => x.id === id)!
        Object.assign(target, checked.value)
        updated = { ...target }
      })
      return ok(updated)
    },

    async deleteProduct(id: string) {
      const s = getState()
      const product = s.products.find((x) => x.id === id)
      if (!product) return fail('Товар не найден')
      const blockers = productDeleteBlockers(id, s)
      if (blockers.length) return fail(blockers.join('; '))
      updateMockState((state) => { state.products = state.products.filter((x) => x.id !== id) })
      return ok(undefined)
    },
  }
}

export function createMockStock(): StockPort {
  const warehouse = createWarehouseService(getState)
  const stock = createStockService(getState, { warehouse })
  return {
    async cell(id: string) {
      const result = stock.cell(id)
      return result ? ok(result) : fail('Ячейка не найдена')
    },
    async product(id: string) {
      if (!getState().products.some((x) => x.id === id)) return fail('Товар не найден')
      return ok(stock.product(id))
    },
  }
}
