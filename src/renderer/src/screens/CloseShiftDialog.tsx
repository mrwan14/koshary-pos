import { Fragment, useState } from 'react'
import type { ZReport } from '@shared/types'
import { formatAmount, toPiasters } from '@shared/pricing'
import { api } from '../api'
import { Button, Modal, toast } from '../components/ui'

export default function CloseShiftDialog({ onClose, onClosed }: { onClose: () => void; onClosed: () => void }) {
  const [counted, setCounted] = useState('')
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<ZReport | null>(null)

  const close = async () => {
    const p = toPiasters(counted)
    if (p === null) return toast.error('اكتب النقدية الموجودة في الدرج')
    setBusy(true)
    try {
      const r = await api.closeShift(p)
      if (!r.printed) toast.error(`لم تتم طباعة التقرير: ${r.printError ?? ''}`)
      setReport(r.report)
    } catch (e) { toast.error((e as Error).message); setBusy(false) }
  }

  if (report) {
    const rows: [string, string][] = [
      ['عدد الطلبات', String(report.ordersCount)], ['المبيعات', formatAmount(report.revenue)],
      ['طلبات ملغاة', `${report.cancelledCount} (${formatAmount(report.cancelledTotal)})`],
      ['نقدية البداية', formatAmount(report.openingCash)], ['النقدية المتوقعة', formatAmount(report.expectedCash)],
      ['النقدية الفعلية', formatAmount(report.countedCash ?? 0)]
    ]
    const diff = report.difference ?? 0
    return (
      <Modal title="تم إغلاق الوردية">
        <dl className="grid grid-cols-2 gap-y-2 text-xl">
          {rows.map(([k, v]) => <Fragment key={k}><dt className="text-muted">{k}</dt><dd className="font-bold tabular text-left">{v}</dd></Fragment>)}
          <dt className="text-2xl font-extrabold">الفرق</dt>
          <dd className={`text-2xl font-extrabold tabular text-left ${diff < 0 ? 'text-danger' : diff > 0 ? 'text-lentil' : 'text-ok'}`}>{formatAmount(diff)}</dd>
        </dl>
        <Button size="lg" className="w-full mt-6" onClick={onClosed}>تم</Button>
      </Modal>
    )
  }

  return (
    <Modal title="إغلاق الوردية" onClose={busy ? undefined : onClose}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); close() }}>
        <p className="text-lg text-muted">عُدّ النقدية الموجودة في الدرج واكتبها هنا. سيُطبع تقرير الوردية.</p>
        <input autoFocus inputMode="decimal" value={counted} aria-label="النقدية الفعلية" placeholder="0"
          onChange={(e) => setCounted(e.target.value.replace(/[^\d.]/g, '').slice(0, 9))}
          className="text-center text-4xl font-bold py-4 rounded-xl border-2 border-line focus:border-brand outline-none tabular" />
        <Button type="submit" variant="danger" size="lg" disabled={busy || !counted}>إغلاق وطباعة التقرير</Button>
      </form>
    </Modal>
  )
}
