import { useEffect, useState } from 'react'
import type { ExpenseCategory, StockItem } from '@shared/types'
import { toPiasters } from '@shared/pricing'
import { api } from '../api'
import { Button, toast } from './ui'

const field = 'w-full p-3 rounded-xl border-2 border-line focus:border-brand outline-none text-lg bg-surface'

/** Record an expense. Cashiers always pay from the drawer; admins can choose. */
export function ExpenseForm({ isAdmin, onSaved, drawerDefault }: { isAdmin: boolean; onSaved: () => void; drawerDefault?: boolean }) {
  const [cats, setCats] = useState<ExpenseCategory[]>([])
  const [categoryId, setCategoryId] = useState<number | ''>('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [fromDrawer, setFromDrawer] = useState(drawerDefault ?? !isAdmin)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.expenseCategories().then(setCats).catch((e) => toast.error(e.message)) }, [])

  const save = async () => {
    const p = toPiasters(amount)
    if (!categoryId) return toast.error('اختر التصنيف')
    if (!p) return toast.error('اكتب المبلغ')
    setBusy(true)
    try {
      await api.addExpense({ categoryId, amount: p, note, fromDrawer })
      toast.ok('تم تسجيل المصروف'); setAmount(''); setNote(''); onSaved()
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="flex flex-col gap-3">
      <div>
        <span className="block font-bold mb-1">التصنيف</span>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="التصنيف">
          {cats.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={categoryId === c.id} onClick={() => setCategoryId(c.id)}
              className={`px-4 py-2 rounded-xl border-2 font-bold ${categoryId === c.id ? 'bg-ink text-white border-ink' : 'border-line hover:border-brand'}`}>{c.name}</button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-[180px_1fr] gap-3">
        <label><span className="block font-bold mb-1">المبلغ (ج.م)</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className={`${field} text-center tabular text-2xl font-bold`} /></label>
        <label><span className="block font-bold mb-1">ملاحظة</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="مثلاً: أنبوبة غاز للمطبخ" className={field} /></label>
      </div>
      {isAdmin && (
        <label className="flex items-center gap-2 font-bold">
          <input type="checkbox" checked={fromDrawer} onChange={(e) => setFromDrawer(e.target.checked)} className="w-5 h-5 accent-[var(--color-brand)]" />
          مدفوع من درج الكاشير (يُخصم من نقدية الوردية المفتوحة)
        </label>
      )}
      {!isAdmin && <p className="text-sm text-muted">سيُخصم المبلغ من نقدية الدرج في ورديتك.</p>}
      <Button type="submit" size="lg" disabled={busy}>{busy ? 'جاري الحفظ…' : 'تسجيل المصروف'}</Button>
    </form>
  )
}

/** Receive (in) or use/spoil (out) a stock item. Receiving with a cost books an expense too. */
export function StockMoveForm({ item, kind, onDone, onCancel }: { item: StockItem; kind: 'in' | 'out'; onDone: () => void; onCancel: () => void }) {
  const [qty, setQty] = useState('')
  const [cost, setCost] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const q = Number(qty)
    if (!q || q <= 0) return toast.error('اكتب الكمية')
    const c = cost ? toPiasters(cost) : null
    if (cost && c === null) return toast.error('التكلفة غير صحيحة')
    setBusy(true)
    try {
      await api.stockMove({ itemId: item.id, kind, qty: q, cost: c ?? undefined, note })
      toast.ok(kind === 'in' ? `تم استلام ${q} ${item.unit} ${item.name}` : `تم صرف ${q} ${item.unit} ${item.name}`)
      onDone()
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className={`rounded-xl border-2 p-3 flex flex-wrap items-end gap-3 ${kind === 'in' ? 'border-ok bg-ok-soft' : 'border-lentil bg-brand-soft'}`}>
      <div className="font-extrabold text-lg w-full">{kind === 'in' ? 'استلام' : 'صرف / تالف'}: {item.name}</div>
      <label><span className="block font-bold mb-1">الكمية ({item.unit})</span>
        <input autoFocus value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className={`${field} !w-32 text-center tabular`} /></label>
      {kind === 'in' && (
        <label><span className="block font-bold mb-1">التكلفة (اختياري)</span>
          <input value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" placeholder="ج.م" className={`${field} !w-36 text-center tabular`} /></label>
      )}
      <label className="flex-1 min-w-40"><span className="block font-bold mb-1">ملاحظة</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={kind === 'in' ? 'مثلاً: من المورد' : 'مثلاً: استخدام اليوم'} className={field} /></label>
      <Button type="submit" size="lg" variant={kind === 'in' ? 'ok' : 'primary'} disabled={busy}>حفظ</Button>
      <Button type="button" size="lg" variant="ghost" onClick={onCancel}>إلغاء</Button>
      {kind === 'in' && cost && <p className="w-full text-sm text-muted">سيُسجَّل المبلغ تلقائياً كمصروف «خامات».</p>}
    </form>
  )
}

export function qtyText(q: number) {
  return Number.isInteger(q) ? String(q) : q.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
}
