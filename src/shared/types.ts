import type { CartLine, Piasters } from './pricing'

export type Role = 'admin' | 'cashier'
export type OrderType = 'dine_in' | 'takeaway' | 'delivery'
export const ORDER_TYPE_LABEL: Record<OrderType, string> = { dine_in: 'صالة', takeaway: 'تيك أواي', delivery: 'توصيل' }

export interface User { id: number; name: string; role: Role; active: boolean; mustChangePin: boolean }
export interface MenuEntry { id: number; name: string; price: Piasters; sort: number; active: boolean }

export interface Shift {
  id: number; userId: number; userName: string; openedAt: string; openingCash: Piasters
  closedAt: string | null; countedCash: Piasters | null
}

export interface ZReport {
  shiftId: number; openedAt: string; closedAt: string | null; openedBy: string
  openingCash: Piasters; ordersCount: number; revenue: Piasters
  cancelledCount: number; cancelledTotal: Piasters
  expectedCash: Piasters; countedCash: Piasters | null; difference: Piasters | null
  drawerExpenses: Piasters; userId: number; closedBy: string | null; closedById: number | null
  /** Paid sales per user who made them, biggest first. */
  cashiers: { userId: number; name: string; orders: number; revenue: Piasters }[]
}

export interface ExpenseCategory { id: number; name: string; sort: number; active: boolean }
export interface Expense {
  id: number; businessDate: string; createdAt: string; categoryId: number; categoryName: string; amount: Piasters
  note: string | null; userId: number; userName: string; shiftId: number | null; fromDrawer: boolean; stockMoveId: number | null
}
export interface StockItem { id: number; name: string; unit: string; minQty: number; sort: number; active: boolean; qty: number; low: boolean }
export interface StockMove {
  id: number; itemId: number; itemName: string; unit: string; kind: 'in' | 'out'; qty: number; cost: Piasters | null
  note: string | null; userId: number; userName: string; createdAt: string; expenseId: number | null
}

export interface OrderLine {
  kind: 'koshary' | 'item'; refId: number; name: string; unitPrice: Piasters; qty: number; lineTotal: Piasters
  addons: { id: number; name: string; price: Piasters }[]
}

export interface Order {
  id: number; dailyNo: number; businessDate: string; createdAt: string; type: OrderType
  subtotal: Piasters; service: Piasters; tax: Piasters; total: Piasters; received: Piasters; change: Piasters
  status: 'paid' | 'cancelled'; userId: number; userName: string; shiftId: number
  cancelReason: string | null; lines: OrderLine[]
  deliveryFee: Piasters; customerName: string | null; customerPhone: string | null; customerAddress: string | null; note: string | null
  /** the area as it was when the order was sold; null for older orders and non-delivery orders */
  deliveryAreaId: number | null; deliveryAreaName: string | null
}

export interface CustomerInput { name?: string; phone?: string; address?: string }
export interface CreateOrderInput {
  clientRef: string; userId: number; type: OrderType; lines: CartLine[]; received: Piasters
  customer?: CustomerInput; note?: string
  /** required for delivery; the fee is read from the area on the server */
  deliveryAreaId?: number
}

export interface Settings {
  shopName: string; address: string; phone: string; footer: string
  taxPct: number; servicePct: number
  printerName: string; paperWidth: 80 | 58; logo: string; backupDir: string
  /** v0.4 flat fee; replaced by delivery areas and kept only so old databases still read */
  deliveryFee: Piasters; kitchenTicket: boolean; kitchenPrinterName: string
  /** admin-editable section titles for the addons and other-items menus */
  addonsTitle: string; itemsTitle: string
}

/** Word the admin types to confirm clearing all test data. */
export const RESET_CONFIRM_WORD = 'مسح'

export const DEFAULT_SETTINGS: Settings = {
  shopName: 'كشري', address: '', phone: '', footer: 'شكراً لزيارتكم',
  taxPct: 0, servicePct: 0, printerName: '', paperWidth: 80, logo: '', backupDir: '',
  deliveryFee: 0, kitchenTicket: true, kitchenPrinterName: '',
  addonsTitle: 'الإضافات', itemsTitle: 'أصناف أخرى'
}

export interface SalesRow { name: string; qty: number; revenue: Piasters }
export interface SalesReport {
  range: { from: string; to: string }
  summary: { revenue: Piasters; orders: number; avgOrder: Piasters; cancelledCount: number; cancelledTotal: Piasters; dishes: number; deliveryFees: Piasters }
  expenses: { total: Piasters; byCategory: { name: string; amount: Piasters }[] }
  /** sales - expenses; null when filtered to one order type */
  net: Piasters | null
  byDay: { date: string; orders: number; revenue: Piasters }[]
  byHour: { hour: number; orders: number; revenue: Piasters }[]
  byType: { type: OrderType; orders: number; revenue: Piasters }[]
  sizes: SalesRow[]
  addons: SalesRow[]
  items: SalesRow[]
  cashiers: { name: string; orders: number; revenue: Piasters }[]
  /** paid delivery orders per area, busiest first; orders from before areas existed are «بدون منطقة» */
  byArea: { name: string; orders: number; fees: Piasters; revenue: Piasters }[]
}
