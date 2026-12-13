import { useEffect, useState } from 'react'
import type { StockItem, StockMove } from '@shared/types'
import { formatAmount } from '@shared/pricing'
import { api } from '../../api'
import { Button, Spinner, Switch, toast } from '../../components/ui'
import { StockMoveForm, qtyText } from '../../components/forms'
import { Panel, SimpleTable } from '../../components/admin'

/** Stock list with receive/use buttons; admins also manage items. Used by the admin dashboard and the cashier dialog. */
export function StockList({ admin = false, onChanged }: { admin?: boolean; onChanged?: () => void }) {
  const [items, setItems] = useState<StockItem[] | null>(null)
  const [moves, setMoves] = useState<StockMove[]>([])
  const [open, setOpen] = useState<{ id: number; kind: 'in' | 'out' } | null>(null)
  const load = () => {
    ;(admin ? api.adminStockItems() : api.stockItems()).then(setItems).catch((e) => toast.error(e.message))
    api.stockMoves().then(setMoves).catch(() => {})
    onChanged?.()
  }
  useEffect(() => { load() }, [])
  if (!items) return <Spinner />
  const visible = admin ? items : items.filter((i) => i.active)
  const low = visible.filter((i) => i.active && i.low)

  return (
    <>
      {low.length > 0 && (
        <div className="rounded-xl bg-[#FFF4D6] text-[#7A5200] px-4 py-3 mb-4 font-bold">قارب على النفاد: {low.map((i) => i.name).join('، ')}</div>
      )}
      <div className="flex flex-col divide-y divide-line">
        {visible.map((i) => (
          <div key={i.id} className={`py-2 ${i.active ? '' : 'opacity-50'}`}>
            <div className="flex items-center gap-3">
              <span className="font-extrabold text-lg flex-1">{i.name}</span>
              {i.low && <span className="rounded-full bg-danger-soft text-danger px-2 py-0.5 text-sm font-bold">ناقص</span>}
              <span className={`tabular text-xl font-extrabold w-28 text-left ${i.qty < 0 ? 'text-danger' : ''}`}>{qtyText(i.qty)} <span className="text-sm text-muted font-bold">{i.unit}</span></span>
              <Button variant="ok" disabled={!i.active} onClick={() => setOpen({ id: i.id, kind: 'in' })}>استلام</Button>
              <Button variant="ghost" disabled={!i.active} onClick={() => setOpen({ id: i.id, kind: 'out' })}>صرف</Button>
            </div>
            {open?.id === i.id && <div className="mt-2"><StockMoveForm item={i} kind={open.kind} onCancel={() => setOpen(null)} onDone={() => { setOpen(null); load() }} /></div>}
          </div>
        ))}
      </div>
      <h3 className="text-lg font-extrabold mt-6 mb-2">آخر الحركات</h3>
      <SimpleTable head={['الصنف', 'الحركة', 'الكمية', 'التكلفة', 'ملاحظة', 'بواسطة', 'الوقت']} empty="لا توجد حركات بعد"
        rows={moves.slice(0, admin ? 100 : 15).map((m) => [
          m.itemName, <span className={m.kind === 'in' ? 'text-ok font-bold' : 'text-lentil font-bold'}>{m.kind === 'in' ? 'استلام' : 'صرف'}</span>,
          `${qtyText(m.qty)} ${m.unit}`, m.cost ? formatAmount(m.cost) : '—', <span className="text-muted">{m.note ?? ''}</span>, m.userName, m.createdAt.slice(5, 16)
        ])} />
    </>
  )
}

export default function StockPanel() {
  const [key, setKey] = useState(0)
  return (
    <>
      <Panel title="المخزن"><StockList admin key={key} /></Panel>
      <ManageItems onSaved={() => setKey((k) => k + 1)} />
    </>
  )
}

function ManageItems({ onSaved }: { onSaved: () => void }) {
  const [items, setItems] = useState<StockItem[] | null>(null)
  const [draft, setDraft] = useState({ name: '', unit: 'كجم', minQty: '' })
  const load = () => api.adminStockItems().then(setItems).catch((e) => toast.error(e.message))
  useEffect(() => { load() }, [])
  const save = async (p: { id?: number; name: string; unit: string; minQty: number; active?: boolean }) => {
    try { await api.saveStockItem(p); toast.ok('تم الحفظ'); load(); onSaved() } catch (e) { toast.error((e as Error).message) }
  }
  if (!items) return null
  const field = 'p-2 rounded-lg border-2 border-line focus:border-brand outline-none bg-surface'
  return (
    <Panel title="أصناف المخزن والحد الأدنى">
      <p className="text-muted text-sm mb-3">الحد الأدنى: لما الكمية تقل عنه يظهر تنبيه «ناقص». اتركه صفر لو مش محتاج تنبيه.</p>
      <table className="w-full">
        <thead><tr className="text-muted text-sm text-right"><th className="pb-2">الصنف</th><th className="pb-2 w-28">الوحدة</th><th className="pb-2 w-28">الحد الأدنى</th><th className="pb-2 w-24 text-center">مفعّل</th><th className="w-20" /></tr></thead>
        <tbody>{items.map((i) => <ItemRow key={i.id} item={i} onSave={save} field={field} />)}</tbody>
      </table>
      <form className="flex gap-2 mt-4" onSubmit={(e) => { e.preventDefault(); if (draft.name.trim()) { save({ name: draft.name, unit: draft.unit, minQty: Number(draft.minQty) || 0 }); setDraft({ name: '', unit: 'كجم', minQty: '' }) } }}>
        <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="صنف جديد" maxLength={60} className={`${field} flex-1`} />
        <input value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} placeholder="الوحدة" maxLength={20} className={`${field} w-28`} />
        <input value={draft.minQty} onChange={(e) => setDraft({ ...draft, minQty: e.target.value.replace(/[^\d.]/g, '') })} placeholder="الحد الأدنى" inputMode="decimal" className={`${field} w-28 tabular`} />
        <Button type="submit">إضافة</Button>
      </form>
    </Panel>
  )
}

function ItemRow({ item, onSave, field }: { item: StockItem; onSave: (p: { id: number; name: string; unit: string; minQty: number; active?: boolean }) => void; field: string }) {
  const [name, setName] = useState(item.name)
  const [unit, setUnit] = useState(item.unit)
  const [min, setMin] = useState(String(item.minQty))
  const dirty = name !== item.name || unit !== item.unit || Number(min) !== item.minQty
  return (
    <tr className={dirty ? 'bg-brand-soft/60' : ''}>
      <td className="py-1 pl-2"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="الصنف" className={`${field} w-full`} /></td>
      <td className="py-1 pl-2"><input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={20} aria-label="الوحدة" className={`${field} w-full`} /></td>
      <td className="py-1 pl-2"><input value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" aria-label="الحد الأدنى" className={`${field} w-full tabular`} /></td>
      <td className="py-1"><div className="flex justify-center"><Switch checked={item.active} label={`${item.name} مفعّل`} onChange={(v) => onSave({ id: item.id, name: item.name, unit: item.unit, minQty: item.minQty, active: v })} /></div></td>
      <td className="py-1">{dirty && <Button onClick={() => onSave({ id: item.id, name, unit, minQty: Number(min) || 0 })}>حفظ</Button>}</td>
    </tr>
  )
}
