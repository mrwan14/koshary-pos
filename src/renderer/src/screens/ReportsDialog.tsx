import { useCallback, useEffect, useState } from 'react'
import type { SalesReport } from '@shared/types'
import { formatAmount } from '@shared/pricing'
import { presetRange, type Preset } from '@shared/dates'
import { api } from '../api'
import { Button, Modal, Spinner, toast } from '../components/ui'
import { BarChart, RankList } from '../components/charts'

const PRESETS: [Preset, string][] = [['today', 'اليوم'], ['week', 'هذا الأسبوع'], ['month', 'هذا الشهر']]
const money = (p: number) => `${formatAmount(p)} ج.م`
const field = 'p-2 rounded-xl border-2 border-line focus:border-brand outline-none bg-surface tabular'

export default function ReportsDialog({ onClose }: { onClose: () => void }) {
  const [preset, setPreset] = useState<Preset | 'custom'>('today')
  const [range, setRange] = useState(presetRange('today'))
  const [report, setReport] = useState<SalesReport | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [asTable, setAsTable] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setReport(await api.salesReport(range.from, range.to)) } catch (e) { setError((e as Error).message) } finally { setLoading(false) }
  }, [range])
  useEffect(() => { load() }, [load])

  const pick = (p: Preset) => { setPreset(p); setRange(presetRange(p)) }
  const doExport = async () => {
    setExporting(true)
    try { const path = await api.exportReport(range.from, range.to); if (path) toast.ok('تم حفظ ملف Excel') } catch (e) { toast.error((e as Error).message) } finally { setExporting(false) }
  }

  const s = report?.summary
  const empty = report && s!.orders === 0 && s!.cancelledCount === 0

  return (
    <Modal title="التقارير" onClose={onClose} width="max-w-6xl">
      {/* filters: one row above the charts */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        {PRESETS.map(([p, l]) => (
          <button key={p} aria-pressed={preset === p} onClick={() => pick(p)}
            className={`px-4 py-2 rounded-xl font-bold border-2 ${preset === p ? 'bg-ink text-white border-ink' : 'border-line hover:border-brand'}`}>{l}</button>
        ))}
        <span className="text-muted mr-2">من</span>
        <input type="date" value={range.from} max={range.to} aria-label="من تاريخ" className={field}
          onChange={(e) => { if (e.target.value) { setPreset('custom'); setRange((r) => ({ ...r, from: e.target.value })) } }} />
        <span className="text-muted">إلى</span>
        <input type="date" value={range.to} min={range.from} aria-label="إلى تاريخ" className={field}
          onChange={(e) => { if (e.target.value) { setPreset('custom'); setRange((r) => ({ ...r, to: e.target.value })) } }} />
        <Button className="mr-auto" onClick={doExport} disabled={exporting || !report || !!empty}>{exporting ? 'جاري الحفظ…' : 'تصدير Excel'}</Button>
      </div>

      {error ? (
        <div className="text-center py-10 flex flex-col items-center gap-3"><p className="text-danger font-bold text-lg">{error}</p><Button onClick={load}>إعادة المحاولة</Button></div>
      ) : !report ? <Spinner /> : (
        <div className={`flex flex-col gap-6 transition-opacity ${loading ? 'opacity-50' : ''}`}>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <Stat label="المبيعات" value={money(s!.revenue)} strong />
            <Stat label="عدد الطلبات" value={String(s!.orders)} />
            <Stat label="متوسط الطلب" value={money(s!.avgOrder)} />
            <Stat label="أطباق الكشري" value={String(s!.dishes)} />
            <Stat label="ملغاة" value={`${s!.cancelledCount}`} sub={s!.cancelledTotal ? money(s!.cancelledTotal) : undefined} />
          </div>

          {empty ? (
            <p className="text-center text-muted text-xl py-12">لا توجد مبيعات في هذه الفترة</p>
          ) : (
            <>
              <div className="flex justify-end -mb-3">
                <button onClick={() => setAsTable((v) => !v)} className="text-sm font-bold text-lentil underline">{asTable ? 'عرض كرسم بياني' : 'عرض كجدول'}</button>
              </div>
              <div className="grid lg:grid-cols-2 gap-6">
                {report.byDay.length > 1 && (
                  <Card title="المبيعات حسب اليوم">
                    {asTable ? <SimpleTable head={['التاريخ', 'الطلبات', 'المبيعات']} rows={report.byDay.map((d) => [d.date, String(d.orders), money(d.revenue)])} /> : (
                      <BarChart ariaLabel="المبيعات حسب اليوم" labelEvery={Math.ceil(report.byDay.length / 10)}
                        data={report.byDay.map((d) => ({ key: d.date, label: d.date.slice(5), value: d.revenue, tip: `${d.date}\n${money(d.revenue)}\n${d.orders} طلب` }))} />
                    )}
                  </Card>
                )}
                <Card title="المبيعات حسب الساعة">
                  {asTable ? <SimpleTable head={['الساعة', 'الطلبات', 'المبيعات']} rows={report.byHour.filter((h) => h.orders).map((h) => [`${h.hour}:00`, String(h.orders), money(h.revenue)])} /> : (
                    <BarChart ariaLabel="المبيعات حسب الساعة" labelEvery={2}
                      data={report.byHour.map((h) => ({ key: String(h.hour), label: String(h.hour), value: h.revenue, tip: `${h.hour}:00 – ${h.hour + 1}:00\n${money(h.revenue)}\n${h.orders} طلب` }))} />
                  )}
                </Card>
                <Card title="الأحجام الأكثر مبيعاً"><RankList rows={report.sizes} money={money} /></Card>
                <Card title="الإضافات الأكثر طلباً"><RankList rows={report.addons} money={money} /></Card>
                {report.items.length > 0 && <Card title="أصناف أخرى"><RankList rows={report.items} money={money} /></Card>}
                <Card title="حسب الكاشير ونوع الطلب">
                  <SimpleTable head={['', 'الطلبات', 'المبيعات']} rows={[
                    ...report.cashiers.map((c) => [c.name, String(c.orders), money(c.revenue)]),
                    ...report.byType.map((t) => [t.type === 'dine_in' ? 'صالة' : 'تيك أواي', String(t.orders), money(t.revenue)])
                  ]} />
                </Card>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  )
}

function Stat({ label, value, sub, strong }: { label: string; value: string; sub?: string; strong?: boolean }) {
  return (
    <div className={`rounded-2xl p-4 border-2 ${strong ? 'border-brand bg-brand-soft' : 'border-line bg-surface'}`}>
      <div className="text-muted font-bold">{label}</div>
      <div className="text-3xl font-extrabold tabular mt-1">{value}</div>
      {sub && <div className="text-sm text-muted tabular">{sub}</div>}
    </div>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border-2 border-line p-4 bg-surface"><h3 className="text-lg font-extrabold mb-4">{title}</h3>{children}</section>
}

function SimpleTable({ head, rows }: { head: string[]; rows: string[][] }) {
  if (rows.length === 0) return <p className="text-muted py-4">لا توجد بيانات</p>
  return (
    <table className="w-full">
      <thead><tr className="text-muted text-right border-b border-line">{head.map((h, i) => <th key={i} className={`py-1 ${i ? 'text-left' : ''}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line last:border-0">{r.map((c, j) => <td key={j} className={`py-1.5 tabular ${j ? 'text-left' : 'font-bold'}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  )
}
