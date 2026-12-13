import { useCallback, useEffect, useState } from 'react'
import type { Expense, ExpenseCategory } from '@shared/types'
import { formatAmount } from '@shared/pricing'
import { api } from '../../api'
import { Button, Icon, Spinner, Switch, toast } from '../../components/ui'
import { ExpenseForm } from '../../components/forms'
import { Panel, RangeBar, SimpleTable, Stat, money, useRange } from '../../components/admin'

export default function ExpensesPanel() {
  const r = useRange('month')
  const [list, setList] = useState<Expense[] | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    setError('')
    api.listExpenses(r.range.from, r.range.to).then(setList).catch((e) => setError(e.message))
  }, [r.range])
  useEffect(() => { load() }, [load])

  const remove = async (e: Expense) => {
    if (!window.confirm(`حذف مصروف ${e.categoryName} بقيمة ${formatAmount(e.amount)} ج.م؟`)) return
    try { await api.deleteExpense(e.id); toast.ok('تم حذف المصروف'); load() } catch (err) { toast.error((err as Error).message) }
  }
  const total = (list ?? []).reduce((a, e) => a + e.amount, 0)
  const drawer = (list ?? []).filter((e) => e.fromDrawer).reduce((a, e) => a + e.amount, 0)

  return (
    <>
      <Panel title="تسجيل مصروف جديد"><ExpenseForm isAdmin onSaved={load} /></Panel>
      <RangeBar r={r} />
      {error ? <p className="text-danger font-bold">{error}</p> : !list ? <Spinner /> : (
        <>
          <div className="grid grid-cols-3 gap-3 mb-5">
            <Stat label="إجمالي المصروفات" value={money(total)} tone="brand" />
            <Stat label="من درج الكاشير" value={money(drawer)} />
            <Stat label="عدد العمليات" value={String(list.length)} />
          </div>
          <Panel title="المصروفات">
            <SimpleTable head={['التصنيف', 'التاريخ', 'ملاحظة', 'بواسطة', 'من الدرج', 'المبلغ', '']} empty="لا توجد مصروفات في هذه الفترة"
              rows={list.map((e) => [
                e.categoryName, e.createdAt.slice(0, 16), <span className="text-muted">{e.note ?? ''}</span>, e.userName, e.fromDrawer ? 'نعم' : '—',
                <b>{formatAmount(e.amount)}</b>,
                <button aria-label="حذف المصروف" onClick={() => remove(e)} className="w-9 h-9 grid place-items-center rounded-lg text-muted hover:text-danger hover:bg-danger-soft"><Icon.trash /></button>
              ])} />
          </Panel>
        </>
      )}
      <Categories />
    </>
  )
}

function Categories() {
  const [cats, setCats] = useState<ExpenseCategory[] | null>(null)
  const [name, setName] = useState('')
  const load = () => api.adminExpenseCategories().then(setCats).catch((e) => toast.error(e.message))
  useEffect(() => { load() }, [])
  const save = async (p: { id?: number; name: string; active?: boolean }) => {
    try { await api.saveExpenseCategory(p); load() } catch (e) { toast.error((e as Error).message) }
  }
  if (!cats) return null
  return (
    <Panel title="تصنيفات المصروفات">
      <div className="flex flex-wrap gap-3 mb-4">
        {cats.map((c) => (
          <label key={c.id} className={`flex items-center gap-2 rounded-xl border-2 border-line px-3 py-2 font-bold ${c.active ? '' : 'opacity-50'}`}>
            {c.name}<Switch checked={c.active} label={`${c.name} مفعّل`} onChange={(v) => save({ id: c.id, name: c.name, active: v })} />
          </label>
        ))}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { save({ name }); setName('') } }}>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="تصنيف جديد" className="p-3 rounded-xl border-2 border-line focus:border-brand outline-none text-lg flex-1" />
        <Button type="submit">إضافة</Button>
      </form>
    </Panel>
  )
}
