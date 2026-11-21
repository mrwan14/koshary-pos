import type { CartLine, Piasters } from './pricing'

export type Role = 'admin' | 'cashier'
export type OrderType = 'dine_in' | 'takeaway'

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
}

export interface CreateOrderInput {
  clientRef: string; userId: number; type: OrderType; lines: CartLine[]; received: Piasters
}

export interface Settings {
  shopName: string; address: string; phone: string; footer: string
  taxPct: number; servicePct: number
  printerName: string; paperWidth: 80 | 58; logo: string; backupDir: string
}

export const DEFAULT_SETTINGS: Settings = {
  shopName: 'كشري', address: '', phone: '', footer: 'شكراً لزيارتكم',
  taxPct: 0, servicePct: 0, printerName: '', paperWidth: 80, logo: '', backupDir: ''
}

export interface SalesRow { name: string; qty: number; revenue: Piasters }
export interface SalesReport {
  range: { from: string; to: string }
  summary: { revenue: Piasters; orders: number; avgOrder: Piasters; cancelledCount: number; cancelledTotal: Piasters; dishes: number }
  byDay: { date: string; orders: number; revenue: Piasters }[]
  byHour: { hour: number; orders: number; revenue: Piasters }[]
  byType: { type: OrderType; orders: number; revenue: Piasters }[]
  sizes: SalesRow[]
  addons: SalesRow[]
  items: SalesRow[]
  cashiers: { name: string; orders: number; revenue: Piasters }[]
}
