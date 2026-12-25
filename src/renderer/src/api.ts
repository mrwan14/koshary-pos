import type { Expense, ExpenseCategory, MenuEntry, Order, Settings, Shift, StockItem, StockMove, User, ZReport, OrderType, SalesReport, CustomerInput } from '@shared/types'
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

export interface Menu { sizes: MenuEntry[]; addons: MenuEntry[]; items: MenuEntry[]; areas: MenuEntry[] }
export interface PrintResult { printed: boolean; printError?: string; kitchenPrinted: boolean | null; kitchenError?: string }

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
  closeShift: (countedCash: number) => call<{ closed: true }>('shift.close', { countedCash }),
  handoverShift: (countedCash: number) => call<Shift>('shift.handover', { countedCash }),
  listShifts: (from: string, to: string, userId?: number) => call<ZReport[]>('shift.list', { from, to, userId }),
  printShift: (id: number) => call<boolean>('shift.print', { id }),
  createOrder: (input: { clientRef: string; type: OrderType; lines: CartLine[]; received: number; customer?: CustomerInput; note?: string; deliveryAreaId?: number }) =>
    call<{ order: Order } & PrintResult>('order.create', input),
  nextNumber: () => call<number>('order.nextNumber'),
  todayOrders: () => call<Order[]>('order.listToday'),
  reprint: (id: number, what: 'receipt' | 'kitchen' = 'receipt') => call<boolean>('order.reprint', { id, what }),
  cancelOrder: (id: number, adminPin: string, reason: string) => call<Order>('order.cancel', { id, adminPin, reason }),
  printers: () => call<{ name: string; displayName: string; isDefault: boolean }[]>('printer.list'),
  adminMenu: () => call<Menu>('admin.menu'),
  saveMenu: (p: { table: 'sizes' | 'addons' | 'items' | 'areas'; id?: number; name: string; price: number; active?: boolean }) => call<MenuEntry>('admin.menu.save', p),
  users: () => call<User[]>('admin.users'),
  saveUser: (p: { id?: number; name: string; role: 'admin' | 'cashier'; active?: boolean; pin?: string }) => call<User>('admin.users.save', p),
  listOrders: (from: string, to: string) => call<Order[]>('order.list', { from, to }),
  salesReport: (from: string, to: string, type?: OrderType | null) => call<SalesReport>('report.sales', { from, to, type }),
  exportReport: (from: string, to: string, type?: OrderType | null) => call<string | null>('report.export', { from, to, type }),
  backupInfo: () => call<{ dir: string; lastBackupDate: string; backups: { name: string; size: number; date: string }[]; resetBackups: { name: string; size: number; date: string }[] }>('backup.info'),
  backupNow: () => call<string>('backup.now'),
  backupOpenFolder: () => call<boolean>('backup.openFolder'),
  backupChooseDir: () => call<string | null>('backup.chooseDir'),
  backupRestore: () => call<boolean>('backup.restore'),
  resetData: (pin: string, confirm: string) => call<{ backup: string }>('admin.resetData', { pin, confirm }),
  previewReceipt: (draft: Partial<Settings>) => call<string>('settings.previewReceipt', draft),
  expenseCategories: () => call<ExpenseCategory[]>('expense.categories'),
  addExpense: (p: { categoryId: number; amount: number; note?: string; fromDrawer?: boolean }) => call<Expense>('expense.add', p),
  shiftExpenses: () => call<Expense[]>('expense.shift'),
  listExpenses: (from: string, to: string) => call<Expense[]>('expense.list', { from, to }),
  deleteExpense: (id: number) => call<boolean>('expense.delete', { id }),
  adminExpenseCategories: () => call<ExpenseCategory[]>('admin.expenseCategories'),
  saveExpenseCategory: (p: { id?: number; name: string; active?: boolean }) => call<ExpenseCategory>('admin.expenseCategory.save', p),
  stockItems: () => call<StockItem[]>('stock.items'),
  stockMove: (p: { itemId: number; kind: 'in' | 'out'; qty: number; cost?: number; note?: string }) => call<StockMove>('stock.move', p),
  stockMoves: (itemId?: number) => call<StockMove[]>('stock.moves', { itemId }),
  adminStockItems: () => call<StockItem[]>('admin.stock.items'),
  saveStockItem: (p: { id?: number; name: string; unit: string; minQty: number; active?: boolean }) => call<StockItem>('admin.stock.save', p),
  testPrint: () => call<boolean>('printer.test')
}
