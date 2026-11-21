import type { MenuEntry, Order, Settings, Shift, User, ZReport, OrderType, SalesReport } from '@shared/types'
import type { CartLine } from '@shared/pricing'

declare global {
  interface Window { pos: { call: (method: string, args?: unknown) => Promise<{ ok: true; data: any } | { ok: false; error: string }> } }
}

export class ApiError extends Error {}

async function call<T>(method: string, args?: unknown): Promise<T> {
  const r = await window.pos.call(method, args)
  if (!r.ok) throw new ApiError(r.error)
  return r.data as T
}

export interface Menu { sizes: MenuEntry[]; addons: MenuEntry[]; items: MenuEntry[] }
export interface PrintResult { printed: boolean; printError?: string }

export const api = {
  publicInfo: () => call<{ shopName: string }>('app.info'),
  login: (pin: string) => call<User>('auth.login', { pin }),
  me: () => call<User | null>('auth.me'),
  logout: () => call<boolean>('auth.logout'),
  changePin: (pin: string) => call<User>('auth.changePin', { pin }),
  menu: () => call<Menu>('menu.get'),
  settings: () => call<Settings>('settings.get'),
  saveSettings: (p: Partial<Settings>) => call<Settings>('settings.set', p),
  currentShift: () => call<Shift | null>('shift.current'),
  openShift: (openingCash: number) => call<Shift>('shift.open', { openingCash }),
  closeShift: (countedCash: number) => call<{ report: ZReport } & PrintResult>('shift.close', { countedCash }),
  createOrder: (input: { clientRef: string; type: OrderType; lines: CartLine[]; received: number }) =>
    call<{ order: Order } & PrintResult>('order.create', input),
  nextNumber: () => call<number>('order.nextNumber'),
  todayOrders: () => call<Order[]>('order.listToday'),
  reprint: (id: number) => call<boolean>('order.reprint', { id }),
  cancelOrder: (id: number, adminPin: string, reason: string) => call<Order>('order.cancel', { id, adminPin, reason }),
  printers: () => call<{ name: string; displayName: string; isDefault: boolean }[]>('printer.list'),
  adminMenu: () => call<Menu>('admin.menu'),
  saveMenu: (p: { table: 'sizes' | 'addons' | 'items'; id?: number; name: string; price: number; active?: boolean }) => call<MenuEntry>('admin.menu.save', p),
  users: () => call<User[]>('admin.users'),
  saveUser: (p: { id?: number; name: string; role: 'admin' | 'cashier'; active?: boolean; pin?: string }) => call<User>('admin.users.save', p),
  listOrders: (from: string, to: string) => call<Order[]>('order.list', { from, to }),
  salesReport: (from: string, to: string) => call<SalesReport>('report.sales', { from, to }),
  exportReport: (from: string, to: string) => call<string | null>('report.export', { from, to }),
  backupInfo: () => call<{ dir: string; lastBackupDate: string; backups: { name: string; size: number; date: string }[] }>('backup.info'),
  backupNow: () => call<string>('backup.now'),
  backupOpenFolder: () => call<boolean>('backup.openFolder'),
  backupChooseDir: () => call<string | null>('backup.chooseDir'),
  backupRestore: () => call<boolean>('backup.restore'),
  previewReceipt: (draft: Partial<Settings>) => call<string>('settings.previewReceipt', draft),
  testPrint: () => call<boolean>('printer.test')
}
