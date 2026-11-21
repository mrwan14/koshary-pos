import { describe, it, expect } from 'vitest'
import ExcelJS from 'exceljs'
import { DatabaseSync } from 'node:sqlite'
import { openDb } from './db/schema'
import { Repo } from './db/repo'
import { salesReport } from './db/reports'
import { buildWorkbook } from './export'

describe('buildWorkbook', () => {
  it('creates RTL sheets with summary, breakdowns and an order list in EGP (not piasters)', async () => {
    const repo = new Repo(openDb(new DatabaseSync(':memory:')))
    const uid = repo.verifyPin('0000')!.id
    repo.openShift(uid, 0, new Date('2026-11-21T08:00:00'))
    const size = repo.listSizes().find((s) => s.name === 'كبير')!
    repo.createOrder({ clientRef: 'a', userId: uid, type: 'takeaway', received: 100000,
      lines: [{ kind: 'koshary', refId: size.id, name: size.name, unitPrice: size.price, addons: [], qty: 2 }] }, new Date('2026-11-21T13:00:00'))
    const range = { from: '2026-11-21', to: '2026-11-21' }

    const buf = await buildWorkbook(salesReport(repo.db, range), repo.listOrders(range))
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buf as any)

    expect(wb.worksheets.map((w) => w.name)).toEqual(['ملخص', 'حسب اليوم', 'الأحجام', 'الإضافات', 'أصناف أخرى', 'حسب الساعة', 'الكاشير', 'الطلبات'])
    const summary = wb.getWorksheet('ملخص')!
    expect(summary.views[0].rightToLeft).toBe(true)
    const rows = summary.getSheetValues().filter(Boolean).map((r: any) => r.slice(1))
    expect(rows).toContainEqual(['إجمالي المبيعات (ج.م)', 90])
    const orders = wb.getWorksheet('الطلبات')!
    expect(orders.rowCount).toBe(2)
    expect(orders.getRow(2).getCell(1).value).toBe(1) // daily number
  })
})
