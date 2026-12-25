import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_SETTINGS, ORDER_TYPE_LABEL, type OrderType, type SalesReport, type Settings } from '@shared/types'
import { api } from '../../api'
import { Button, Spinner, toast } from '../../components/ui'
import { BarChart, RankList } from '../../components/charts'
import { Panel, RangeBar, Segmented, SimpleTable, Stat, money, useRange } from '../../components/admin'

type TypeFilter = OrderType | 'all'
const TYPE_OPTIONS: [TypeFilter, string][] = [['all', 'الكل'], ['dine_in', 'صالة'], ['takeaway', 'تيك أواي'], ['delivery', 'توصيل']]

export default function ReportsPanel() {
  const r = useRange('today')
  const [type, setType] = useState<TypeFilter>('all')
  const [report, setReport] = useState<SalesReport | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [asTable, setAsTable] = useState(false)
  const [titles, setTitles] = useState<Pick<Settings, 'addonsTitle' | 'itemsTitle'>>(DEFAULT_SETTINGS)
  useEffect(() => { api.settings().then(setTitles).catch(() => {}) }, [])
  const t = type === 'all' ? null : type

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setReport(await api.salesReport(r.range.from, r.range.to, t)) } catch (e) { setError((e as Error).message) } finally { setLoading(false) }
  }, [r.range, t])
  useEffect(() => { load() }, [load])

  const doExport = async () => {
    setExporting(true)
    try { if (await api.exportReport(r.range.from, r.range.to, t)) toast.ok('تم حفظ ملف Excel') } catch (e) { toast.error((e as Error).message) } finally { setExporting(false) }
  }

  const s = report?.summary
  return (
    <>
      <RangeBar r={r}>
        <Segmented label="نوع الطلب" value={type} options={TYPE_OPTIONS} onChange={setType} />
        <Button className="mr-auto" onClick={doExport} disabled={exporting || !report}>{exporting ? 'جاري الحفظ…' : 'تصدير Excel'}</Button>
      </RangeBar>

      {error ? (
        <div className="text-center py-10 flex flex-col items-center gap-3"><p className="text-danger font-bold text-lg">{error}</p><Button onClick={load}>إعادة المحاولة</Button></div>
      ) : !report || !s ? <Spinner /> : (
        <div className={`transition-opacity ${loading ? 'opacity-50' : ''}`}>
          <div className="grid grid-cols-2 xl:grid-cols-5 gap-3 mb-5">
            <Stat label={t ? `مبيعات ${ORDER_TYPE_LABEL[t]}` : 'المبيعات'} value={money(s.revenue)} tone="brand" />
            {report.net !== null ? (
              <>
                <Stat label="المصروفات" value={money(report.expenses.total)} />
                <Stat label="الصافي" value={money(report.net)} tone={report.net >= 0 ? 'ok' : 'danger'} sub="المبيعات − المصروفات" />
              </>
            ) : <Stat label="أطباق الكشري" value={String(s.dishes)} />}
            <Stat label="عدد الطلبات" value={String(s.orders)} sub={`متوسط ${money(s.avgOrder)}`} />
            <Stat label="ملغاة" value={String(s.cancelledCount)} sub={s.cancelledTotal ? money(s.cancelledTotal) : undefined} />
          </div>

          <Panel title="حسب نوع الطلب">
            <div className="grid grid-cols-3 gap-3">
              {report.byType.map((b) => {
                const share = report.byType.reduce((a, x) => a + x.revenue, 0)
                const pct = share ? Math.round((b.revenue / share) * 100) : 0
                return (
                  <button key={b.type} onClick={() => setType(type === b.type ? 'all' : b.type)} aria-pressed={type === b.type}
                    className={`text-right rounded-xl border-2 p-4 transition ${type === b.type ? 'border-brand bg-brand-soft' : 'border-line hover:border-brand'}`}>
                    <div className="font-bold text-muted">{ORDER_TYPE_LABEL[b.type]}</div>
                    <div className="text-2xl font-extrabold tabular">{money(b.revenue)}</div>
                    <div className="text-sm text-muted tabular">{b.orders} طلب · {pct}%</div>
                    <div className="h-1.5 mt-2 rounded bg-bg overflow-hidden"><div className="h-full rounded" style={{ width: `${pct}%`, background: 'var(--color-brand)' }} /></div>
                  </button>
                )
              })}
            </div>
            {t === 'delivery' && s.deliveryFees > 0 && <p className="text-muted mt-3">منها رسوم توصيل: <b className="text-ink tabular">{money(s.deliveryFees)}</b></p>}
          </Panel>

          {(t === null || t === 'delivery') && report.byArea.length > 0 && (
            <Panel title="التوصيل حسب المنطقة">
              <SimpleTable head={['المنطقة', 'الطلبات', 'رسوم التوصيل', 'المبيعات']}
                rows={report.byArea.map((a) => [a.name, String(a.orders), money(a.fees), money(a.revenue)])} />
            </Panel>
          )}

          {s.orders === 0 && s.cancelledCount === 0 ? (
            <p className="text-center text-muted text-xl py-10">لا توجد مبيعات {t ? ORDER_TYPE_LABEL[t] : ''} في هذه الفترة</p>
          ) : (
            <>
              <div className="flex justify-end mb-2">
                <button onClick={() => setAsTable((v) => !v)} className="text-sm font-bold text-lentil underline">{asTable ? 'عرض كرسم بياني' : 'عرض كجدول'}</button>
              </div>
              <div className="grid xl:grid-cols-2 gap-x-5">
                {report.byDay.length > 1 && (
                  <Panel title="المبيعات حسب اليوم">
                    {asTable ? <SimpleTable head={['التاريخ', 'الطلبات', 'المبيعات']} rows={report.byDay.map((d) => [d.date, String(d.orders), money(d.revenue)])} /> : (
                      <BarChart ariaLabel="المبيعات حسب اليوم" labelEvery={Math.ceil(report.byDay.length / 10)}
                        data={report.byDay.map((d) => ({ key: d.date, label: d.date.slice(5), value: d.revenue, tip: `${d.date}\n${money(d.revenue)}\n${d.orders} طلب` }))} />
                    )}
                  </Panel>
                )}
                <Panel title="المبيعات حسب الساعة">
                  {asTable ? <SimpleTable head={['الساعة', 'الطلبات', 'المبيعات']} rows={report.byHour.filter((h) => h.orders).map((h) => [`${h.hour}:00`, String(h.orders), money(h.revenue)])} /> : (
                    <BarChart ariaLabel="المبيعات حسب الساعة" labelEvery={2}
                      data={report.byHour.map((h) => ({ key: String(h.hour), label: String(h.hour), value: h.revenue, tip: `${h.hour}:00 – ${h.hour + 1}:00\n${money(h.revenue)}\n${h.orders} طلب` }))} />
                  )}
                </Panel>
                <Panel title="دخل كل كاشير"><SimpleTable head={['الكاشير', 'الطلبات', 'المبيعات']} rows={report.cashiers.map((c) => [c.name, String(c.orders), money(c.revenue)])} /></Panel>
                {report.net !== null && (
                  <Panel title="المصروفات حسب التصنيف">
                    <SimpleTable head={['التصنيف', 'المبلغ']} rows={report.expenses.byCategory.map((c) => [c.name, money(c.amount)])} empty="لا توجد مصروفات في هذه الفترة" />
                  </Panel>
                )}
                <Panel title="الأحجام الأكثر مبيعاً"><RankList rows={report.sizes} money={money} /></Panel>
                <Panel title={`${titles.addonsTitle} — الأكثر طلباً`}><RankList rows={report.addons} money={money} /></Panel>
                {report.items.length > 0 && <Panel title={titles.itemsTitle}><RankList rows={report.items} money={money} /></Panel>}
              </div>
            </>
          )}
        </div>
      )}
    </>
  )
}
