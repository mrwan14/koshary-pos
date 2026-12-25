import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RESET_CONFIRM_WORD, type MenuEntry, type Settings, type User } from '@shared/types'
import { toInputAmount, toPiasters } from '@shared/pricing'
import { api, type Menu } from '../api'
import { Button, Icon, Modal, Spinner, Switch, toast } from '../components/ui'
import ReportsPanel from './admin/ReportsPanel'
import ShiftsPanel from './admin/ShiftsPanel'
import ExpensesPanel from './admin/ExpensesPanel'
import StockPanel from './admin/StockPanel'
import { OrdersView } from './OrdersDialog'

type Section = 'reports' | 'shifts' | 'orders' | 'expenses' | 'stock' | 'menu' | 'areas' | 'users' | 'shop' | 'printer' | 'backup'
const SECTIONS: { id: Section; label: string; hint: string; icon: keyof typeof Icon; group: 'ops' | 'settings' }[] = [
  { id: 'reports', label: 'التقارير', hint: 'المبيعات والمصروفات والصافي حسب نوع الطلب', icon: 'chart', group: 'ops' },
  { id: 'shifts', label: 'الورديات', hint: 'دخل كل كاشير وفرق الدرج', icon: 'clock', group: 'ops' },
  { id: 'orders', label: 'الطلبات', hint: 'كل الطلبات، إعادة الطباعة والإلغاء', icon: 'receipt', group: 'ops' },
  { id: 'expenses', label: 'المصروفات', hint: 'تسجيل ومراجعة المصروفات', icon: 'wallet', group: 'ops' },
  { id: 'stock', label: 'المخزن', hint: 'الكميات والاستلام والصرف', icon: 'box', group: 'ops' },
  { id: 'menu', label: 'الأسعار والإضافات', hint: 'أحجام الكشري، الإضافات، المشروبات', icon: 'menu', group: 'settings' },
  { id: 'areas', label: 'مناطق التوصيل', hint: 'المناطق ورسوم التوصيل لكل منطقة', icon: 'pin', group: 'settings' },
  { id: 'users', label: 'الموظفون', hint: 'الكاشيرية والمديرين والأرقام السرية', icon: 'users', group: 'settings' },
  { id: 'shop', label: 'المحل والإيصال', hint: 'الاسم، اللوجو، الضريبة والخدمة', icon: 'store', group: 'settings' },
  { id: 'printer', label: 'الطابعات', hint: 'طابعة الإيصال وطابعة المطبخ', icon: 'print', group: 'settings' },
  { id: 'backup', label: 'النسخ الاحتياطي', hint: 'حفظ واسترجاع البيانات', icon: 'db', group: 'settings' }
]
const field = 'w-full p-3 rounded-xl border-2 border-line focus:border-brand outline-none text-lg bg-surface'

export default function AdminPage({ user, onClose, initial = 'reports' }: { user: User; onClose: () => void; initial?: Section }) {
  const [section, setSection] = useState<Section>(initial)
  const dirty = useRef(false) // set by sections with unsaved edits
  const leave = (fn: () => void) => {
    if (dirty.current && !window.confirm('لديك تغييرات غير محفوظة. هل تريد تركها؟')) return
    dirty.current = false
    fn()
  }
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement)?.closest('input,select,textarea')) leave(onClose) }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })
  const markDirty = useCallback((d: boolean) => { dirty.current = d }, [])
  const current = SECTIONS.find((s) => s.id === section)!

  return (
    <div className="h-full flex flex-col bg-bg">
      <header className="flex items-center gap-4 px-5 py-3 bg-surface border-b border-line">
        <button onClick={() => leave(onClose)} className="flex items-center gap-1 font-bold text-lg rounded-xl px-3 py-2 hover:bg-bg">
          <Icon.back className="w-6 h-6" />رجوع للكاشير
        </button>
        <h1 className="text-2xl font-extrabold">لوحة المدير</h1>
      </header>
      <div className="flex-1 min-h-0 flex">
        <nav className="w-72 shrink-0 bg-surface border-l border-line p-3 flex flex-col gap-1 overflow-auto" aria-label="أقسام لوحة المدير">
          {SECTIONS.map((s, i) => {
            const Ico = Icon[s.icon]
            const on = s.id === section
            return (
              <div key={s.id}>
              {i > 0 && SECTIONS[i - 1].group !== s.group && <div className="text-xs font-extrabold text-muted px-4 pt-4 pb-1">الإعدادات</div>}
              <button onClick={() => leave(() => setSection(s.id))} aria-current={on ? 'page' : undefined}
                className={`w-full text-right rounded-xl px-4 py-2.5 flex gap-3 items-start ${on ? 'bg-ink text-white' : 'hover:bg-bg'}`}>
                <Ico className="w-6 h-6 mt-0.5 shrink-0" />
                <span><span className="block font-extrabold text-lg">{s.label}</span><span className={`block text-sm ${on ? 'text-white/70' : 'text-muted'}`}>{s.hint}</span></span>
              </button>
              </div>
            )
          })}
        </nav>
        <main className="flex-1 min-w-0 overflow-auto">
          <div className={`${current.group === 'ops' ? 'max-w-7xl' : 'max-w-5xl'} mx-auto p-6 pb-28`}>
            <h2 className="text-3xl font-extrabold mb-1">{current.label}</h2>
            <p className="text-muted mb-6">{current.hint}</p>
            {section === 'reports' && <ReportsPanel />}
            {section === 'shifts' && <ShiftsPanel />}
            {section === 'orders' && <OrdersView isAdmin />}
            {section === 'expenses' && <ExpensesPanel />}
            {section === 'stock' && <StockPanel />}
            {section === 'menu' && <MenuSection setDirty={markDirty} />}
            {section === 'areas' && <MenuSection setDirty={markDirty} areasOnly />}
            {section === 'users' && <UsersSection me={user} />}
            {section === 'shop' && <ShopSection setDirty={markDirty} />}
            {section === 'printer' && <PrinterSection />}
            {section === 'backup' && <BackupSection />}
          </div>
        </main>
      </div>
    </div>
  )
}

function Card({ title, sub, children, action }: { title: React.ReactNode; sub?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="bg-surface rounded-2xl border border-line p-5 mb-5">
      <div className="flex items-start gap-3 mb-4">
        <div className="flex-1">{typeof title === 'string' ? <h3 className="text-xl font-extrabold">{title}</h3> : title}{sub && <p className="text-muted text-sm">{sub}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Sticky bar shown while a section has unsaved edits. */
function SaveBar({ count, busy, onSave, onDiscard }: { count: number; busy: boolean; onSave: () => void; onDiscard: () => void }) {
  if (!count) return null
  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 bg-ink text-white rounded-2xl shadow-2xl px-5 py-3 flex items-center gap-4" role="status">
      <span className="font-bold">لديك {count} {count === 1 ? 'تغيير' : 'تغييرات'} غير محفوظة</span>
      <button onClick={onDiscard} disabled={busy} className="font-bold text-white/70 hover:text-white px-2">تجاهل</button>
      <Button variant="primary" disabled={busy} onClick={onSave}>{busy ? 'جاري الحفظ…' : 'حفظ التغييرات'}</Button>
    </div>
  )
}

// ======================= menu =======================
type Table = 'sizes' | 'addons' | 'items' | 'areas'
type Titles = Pick<Settings, 'addonsTitle' | 'itemsTitle'>
type Row = { key: string; table: Table; id?: number; name: string; price: string; active: boolean; orig?: MenuEntry }

const toRows = (table: Table, list: MenuEntry[]): Row[] =>
  list.map((e) => ({ key: `${table}-${e.id}`, table, id: e.id, name: e.name, price: toInputAmount(e.price), active: e.active, orig: e }))
const isDirty = (r: Row) => !r.orig || r.name !== r.orig.name || r.price !== toInputAmount(r.orig.price) || r.active !== r.orig.active

/** The menu tables, or (areasOnly) the delivery areas: the same name / price / on-off editor. */
function MenuSection({ setDirty, areasOnly = false }: { setDirty: (d: boolean) => void; areasOnly?: boolean }) {
  const rowsOf = (m: Menu): Row[] => areasOnly ? toRows('areas', m.areas) : [...toRows('sizes', m.sizes), ...toRows('addons', m.addons), ...toRows('items', m.items)]
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  // section titles shown to the cashier; saved with the same Save bar as the rows
  const [titles, setTitles] = useState<Titles | null>(null)
  const [savedTitles, setSavedTitles] = useState<Titles | null>(null)

  const load = async () => {
    try {
      const [m, st]: [Menu, Settings] = await Promise.all([api.adminMenu(), api.settings()])
      setRows(rowsOf(m))
      const t = { addonsTitle: st.addonsTitle, itemsTitle: st.itemsTitle }
      setTitles(t); setSavedTitles(t)
      setErrors({})
    } catch (e) { toast.error((e as Error).message) }
  }
  useEffect(() => { load() }, [])

  const changed = useMemo(() => (rows ?? []).filter((r) => isDirty(r) && (r.orig || r.name.trim() || r.price)), [rows])
  const changedTitles = (Object.keys(titles ?? {}) as (keyof Titles)[]).filter((k) => titles![k] !== savedTitles![k])
  const changeCount = changed.length + changedTitles.length
  useEffect(() => { setDirty(changeCount > 0) }, [changeCount, setDirty])
  if (!rows || !titles) return <Spinner />

  const update = (key: string, p: Partial<Row>) => setRows((rs) => rs!.map((r) => (r.key === key ? { ...r, ...p } : r)))
  const addRow = (table: Table) => setRows((rs) => [...rs!, { key: `new-${Date.now()}`, table, name: '', price: '', active: true }])
  const removeDraft = (key: string) => setRows((rs) => rs!.filter((r) => r.key !== key))

  const save = async () => {
    setBusy(true)
    const errs: Record<string, string> = {}
    if (changedTitles.length) {
      const patch = Object.fromEntries(changedTitles.map((k) => [k, titles[k]])) as Partial<Titles>
      if (changedTitles.some((k) => !titles[k].trim())) for (const k of changedTitles) { if (!titles[k].trim()) errs[k] = 'اكتب اسم القسم' }
      else {
        try { const st = await api.saveSettings(patch); setSavedTitles({ addonsTitle: st.addonsTitle, itemsTitle: st.itemsTitle }); setTitles({ addonsTitle: st.addonsTitle, itemsTitle: st.itemsTitle }) }
        catch (e) { for (const k of changedTitles) errs[k] = (e as Error).message }
      }
    }
    for (const r of changed) {
      const price = toPiasters(r.price)
      if (!r.name.trim()) { errs[r.key] = 'اكتب الاسم'; continue }
      if (price === null) { errs[r.key] = 'السعر غير صحيح'; continue }
      try { await api.saveMenu({ table: r.table, id: r.id, name: r.name, price, active: r.active }) }
      catch (e) { errs[r.key] = (e as Error).message }
    }
    setBusy(false)
    if (Object.keys(errs).length) {
      toast.error('بعض الصفوف لم تُحفظ، راجع الخانات باللون الأحمر')
      // keep the failed edits on screen, refresh the rest
      const failed = rows.filter((r) => errs[r.key])
      const m = await api.adminMenu()
      const fresh = rowsOf(m)
      setRows([...fresh.map((f) => failed.find((x) => x.key === f.key) ?? f), ...failed.filter((x) => !x.orig)])
      setErrors(errs)
    } else {
      toast.ok('تم حفظ التغييرات')
      load()
    }
  }

  const table = (t: Table, title: string, sub: string, canAdd: boolean, titleKey?: keyof Titles) => {
    const list = rows.filter((r) => r.table === t)
    const heading = titleKey ? (
      <>
        <input value={titles[titleKey]} maxLength={40} aria-label="اسم القسم" title="اضغط لتغيير اسم القسم كما يظهر للكاشير"
          onChange={(e) => setTitles((x) => ({ ...x!, [titleKey]: e.target.value }))}
          className={`text-xl font-extrabold bg-transparent rounded-lg px-2 -mx-2 py-0.5 border-2 border-transparent hover:border-line focus:border-brand outline-none w-full max-w-sm
            ${titles[titleKey] !== savedTitles![titleKey] ? 'bg-brand-soft/60' : ''}`} />
        {errors[titleKey] && <div className="text-danger text-sm font-bold">{errors[titleKey]}</div>}
      </>
    ) : title
    return (
      <Card title={heading} sub={sub} action={canAdd && <Button variant="ghost" onClick={() => addRow(t)}><span className="flex items-center gap-1"><Icon.plus />إضافة</span></Button>}>
        {list.length === 0 ? (
          t === 'areas'
            ? <div className="py-3"><p className="font-bold">لا توجد مناطق توصيل بعد.</p><p className="text-muted">اضغط «إضافة» واكتب اسم المنطقة ورسم التوصيل لها. بدون مناطق لا يستطيع الكاشير عمل طلب توصيل.</p></div>
            : <p className="text-muted py-3">لا يوجد شيء بعد — اضغط «إضافة».</p>
        ) : (
          <table className="w-full">
            <thead><tr className="text-muted text-right text-sm"><th className="pb-2 font-bold">{t === 'areas' ? 'المنطقة' : 'الاسم'}</th><th className="pb-2 font-bold w-40">{t === 'areas' ? 'رسم التوصيل (ج.م)' : 'السعر (ج.م)'}</th><th className="pb-2 font-bold w-24 text-center">{t === 'areas' ? 'متاحة' : 'متاح للبيع'}</th><th className="w-10" /></tr></thead>
            <tbody>
              {list.map((r) => {
                const d = isDirty(r)
                return (
                  <tr key={r.key} className={`${d ? 'bg-brand-soft/60' : ''} ${!r.active ? 'opacity-60' : ''}`}>
                    <td className="py-1.5 pl-2 align-top">
                      <input value={r.name} maxLength={60} placeholder="الاسم" aria-label="الاسم" autoFocus={!r.orig}
                        onChange={(e) => update(r.key, { name: e.target.value })} className={field} />
                      {errors[r.key] && <div className="text-danger text-sm font-bold mt-1">{errors[r.key]}</div>}
                    </td>
                    <td className="py-1.5 pl-2 align-top">
                      <input value={r.price} inputMode="decimal" placeholder="0" aria-label="السعر"
                        onChange={(e) => update(r.key, { price: e.target.value.replace(/[^\d.]/g, '') })} className={`${field} text-center tabular`} />
                    </td>
                    <td className="py-1.5 align-middle"><div className="flex justify-center"><Switch checked={r.active} onChange={(v) => update(r.key, { active: v })} label={`${r.name} متاح للبيع`} /></div></td>
                    <td className="py-1.5 align-middle">
                      {!r.orig && <button aria-label="إلغاء الصف" onClick={() => removeDraft(r.key)} className="w-9 h-9 grid place-items-center text-muted hover:text-danger"><Icon.x /></button>}
                      {r.orig && d && <span className="w-2.5 h-2.5 rounded-full bg-brand inline-block" title="تم التعديل" />}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Card>
    )
  }

  if (areasOnly) return (
    <>
      {table('areas', 'مناطق التوصيل', 'يختار الكاشير المنطقة عند طلب التوصيل، ويُضاف رسمها على الطلب بدون ضريبة. أوقف المنطقة بدل حذفها، فالطلبات القديمة تحتفظ باسمها.', true)}
      <SaveBar count={changeCount} busy={busy} onSave={save} onDiscard={load} />
    </>
  )
  return (
    <>
      {table('sizes', 'أحجام الكشري', 'الأحجام الأربعة الثابتة — غيّر السعر أو أوقف حجماً لا تبيعه.', false)}
      {table('addons', titles.addonsTitle, 'تظهر للكاشير بعد اختيار طبق الكشري. اضغط على العنوان لتغيير اسمه.', true, 'addonsTitle')}
      {table('items', titles.itemsTitle, 'مشروبات، حلويات، أي شيء بسعر ثابت. اضغط على العنوان لتغيير اسمه.', true, 'itemsTitle')}
      <SaveBar count={changeCount} busy={busy} onSave={save} onDiscard={load} />
    </>
  )
}

// ======================= users =======================
function UsersSection({ me }: { me: User }) {
  const [users, setUsers] = useState<User[] | null>(null)
  const load = () => api.users().then(setUsers).catch((e) => toast.error(e.message))
  useEffect(() => { load() }, [])
  if (!users) return <Spinner />
  const admins = users.filter((u) => u.role === 'admin' && u.active).length
  return (
    <>
      {admins < 2 && (
        <div className="rounded-xl bg-[#FFF4D6] text-[#7A5200] px-4 py-3 mb-5 font-bold flex gap-2 items-center"><Icon.warn />ننصح بإضافة مدير ثانٍ، حتى يستطيع تغيير رقمك السري لو نسيته.</div>
      )}
      <Card title="الموظفون الحاليون" sub="كل موظف يدخل برقم سري من 4 أرقام مختلف عن الباقين.">
        <div className="flex flex-col divide-y divide-line">
          {users.map((u) => <UserRow key={u.id} user={u} isMe={u.id === me.id} onSaved={load} />)}
        </div>
      </Card>
      <NewUser onSaved={load} />
    </>
  )
}

function RolePicker({ value, onChange, disabled }: { value: 'admin' | 'cashier'; onChange: (r: 'admin' | 'cashier') => void; disabled?: boolean }) {
  return (
    <div className="inline-flex rounded-xl border-2 border-line p-0.5" role="radiogroup" aria-label="الصلاحية">
      {([['cashier', 'كاشير'], ['admin', 'مدير']] as const).map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} disabled={disabled} onClick={() => onChange(v)}
          className={`px-4 py-1.5 rounded-lg font-bold disabled:opacity-50 ${value === v ? 'bg-ink text-white' : ''}`}>{l}</button>
      ))}
    </div>
  )
}

function UserRow({ user, isMe, onSaved }: { user: User; isMe: boolean; onSaved: () => void }) {
  const [name, setName] = useState(user.name)
  const [role, setRole] = useState(user.role)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const dirty = name !== user.name || role !== user.role || pin.length > 0

  const save = async (patch: { active?: boolean } = {}) => {
    if (!name.trim()) return toast.error('اكتب الاسم')
    if (pin && pin.length !== 4) return toast.error('الرقم السري 4 أرقام')
    setBusy(true)
    try { await api.saveUser({ id: user.id, name, role, active: patch.active ?? user.active, pin: pin || undefined }); toast.ok('تم الحفظ'); setPin(''); onSaved() }
    catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className={`py-3 flex flex-wrap items-center gap-3 ${!user.active ? 'opacity-60' : ''}`}>
      <div className="flex-1 min-w-48 flex items-center gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="الاسم" className={field} />
        {isMe && <span className="shrink-0 rounded-full bg-brand-soft text-brand-dark px-3 py-1 text-sm font-extrabold">أنت</span>}
      </div>
      <RolePicker value={role} onChange={setRole} disabled={isMe} />
      <input type="password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="رقم سري جديد" inputMode="numeric"
        aria-label={`رقم سري جديد لـ ${user.name}`} dir="ltr" className={`${field} !w-40 text-center tabular`} />
      <label className="flex items-center gap-2 font-bold text-sm" title={isMe ? 'لا يمكنك إيقاف حسابك' : ''}>
        <Switch checked={user.active} disabled={isMe || busy} onChange={(v) => save({ active: v })} label={`${user.name} مفعّل`} />
        {user.active ? 'مفعّل' : 'موقوف'}
      </label>
      <Button type="submit" disabled={busy || !dirty} className={dirty ? '' : 'invisible'}>حفظ</Button>
    </form>
  )
}

function NewUser({ onSaved }: { onSaved: () => void }) {
  const [name, setName] = useState('')
  const [role, setRole] = useState<'admin' | 'cashier'>('cashier')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!name.trim()) return toast.error('اكتب اسم الموظف')
    if (pin.length !== 4) return toast.error('الرقم السري لازم يكون 4 أرقام')
    setBusy(true)
    try { await api.saveUser({ name, role, pin }); toast.ok(`تمت إضافة ${name}`); setName(''); setPin(''); setRole('cashier'); onSaved() }
    catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Card title="إضافة موظف جديد">
      <form onSubmit={(e) => { e.preventDefault(); save() }} className="flex flex-wrap items-end gap-3">
        <label className="flex-1 min-w-48"><span className="block font-bold mb-1">الاسم</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={field} /></label>
        <div><span className="block font-bold mb-1">الصلاحية</span><RolePicker value={role} onChange={setRole} /></div>
        <label><span className="block font-bold mb-1">الرقم السري (4 أرقام)</span>
          <input type="password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" dir="ltr" className={`${field} !w-40 text-center tabular`} /></label>
        <Button type="submit" size="lg" disabled={busy}>إضافة</Button>
      </form>
    </Card>
  )
}

// ======================= shop + live receipt preview =======================
function ShopSection({ setDirty }: { setDirty: (d: boolean) => void }) {
  const [saved, setSaved] = useState<Settings | null>(null)
  const [s, setS] = useState<Settings | null>(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.settings().then((x) => { setSaved(x); setS(x) }).catch((e) => toast.error(e.message)) }, [])

  const keys = ['shopName', 'address', 'phone', 'footer', 'taxPct', 'servicePct', 'logo', 'paperWidth'] as const
  const changed = s && saved ? keys.filter((k) => s[k] !== saved[k]).length : 0
  useEffect(() => { setDirty(changed > 0) }, [changed, setDirty])

  // live preview, debounced
  useEffect(() => {
    if (!s) return
    const t = setTimeout(() => { api.previewReceipt(s).then(setPreview).catch(() => {}) }, 250)
    return () => clearTimeout(t)
  }, [s])

  if (!s || !saved) return <Spinner />
  const set = (p: Partial<Settings>) => setS({ ...s, ...p })
  const onLogo = (f: File | undefined) => {
    if (!f) return
    if (f.size > 300_000) return toast.error('الصورة كبيرة، اختر صورة أقل من 300 كيلوبايت')
    const r = new FileReader()
    r.onload = () => set({ logo: String(r.result) })
    r.readAsDataURL(f)
  }
  const save = async () => {
    setBusy(true)
    try {
      const out = await api.saveSettings({ shopName: s.shopName, address: s.address, phone: s.phone, footer: s.footer, taxPct: s.taxPct, servicePct: s.servicePct, logo: s.logo, paperWidth: s.paperWidth })
      setSaved(out); setS(out); toast.ok('تم الحفظ')
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  const text = (k: 'shopName' | 'address' | 'phone' | 'footer', label: string, placeholder = '') => (
    <label className="block"><span className="block font-bold mb-1">{label}</span>
      <input value={s[k]} maxLength={120} placeholder={placeholder} onChange={(e) => set({ [k]: e.target.value })} className={field} /></label>
  )

  return (
    <div className="grid grid-cols-[1fr_auto] gap-6 items-start">
      <div>
        <Card title="بيانات المحل" sub="تظهر أعلى الإيصال.">
          <div className="flex flex-col gap-4">
            {text('shopName', 'اسم المحل')}
            <div className="grid grid-cols-2 gap-4">{text('phone', 'التليفون', '0100 000 0000')}{text('address', 'العنوان')}</div>
            {text('footer', 'رسالة أسفل الإيصال', 'شكراً لزيارتكم')}
            <div>
              <span className="block font-bold mb-1">اللوجو</span>
              <div className="flex items-center gap-3">
                {s.logo ? <img src={s.logo} alt="اللوجو" className="h-16 w-16 object-contain rounded-lg border border-line bg-white" /> : <div className="h-16 w-16 rounded-lg border-2 border-dashed border-line grid place-items-center text-muted text-xs">لا يوجد</div>}
                <label className="cursor-pointer rounded-xl border-2 border-line px-4 py-2 font-bold hover:border-brand">
                  اختيار صورة<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => onLogo(e.target.files?.[0])} />
                </label>
                {s.logo && <Button variant="ghost" onClick={() => set({ logo: '' })}>إزالة</Button>}
              </div>
            </div>
          </div>
        </Card>
        <Card title="الضريبة والخدمة" sub="الخدمة على طلبات الصالة فقط، والضريبة على كل الطلبات. اتركها صفر لو مش بتضيفها.">
          <div className="grid grid-cols-2 gap-4">
            {(['servicePct', 'taxPct'] as const).map((k) => (
              <label key={k}><span className="block font-bold mb-1">{k === 'servicePct' ? 'الخدمة' : 'الضريبة'} %</span>
                <input type="number" min={0} max={100} step="0.5" value={s[k]} onChange={(e) => set({ [k]: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} className={`${field} tabular`} /></label>
            ))}
          </div>
        </Card>
        <Card title="عرض ورق الإيصال">
          <div className="flex gap-2">
            {([80, 58] as const).map((w) => (
              <button key={w} type="button" aria-pressed={s.paperWidth === w} onClick={() => set({ paperWidth: w })}
                className={`px-6 py-3 rounded-xl border-2 font-bold text-lg ${s.paperWidth === w ? 'bg-ink text-white border-ink' : 'border-line'}`}>{w} مم</button>
            ))}
          </div>
        </Card>
      </div>
      <div className="sticky top-0">
        <div className="text-sm font-bold text-muted mb-2">معاينة الإيصال</div>
        <div className="rounded-xl bg-[#e9e4dc] p-4 shadow-inner">
          {preview
            ? <iframe title="معاينة الإيصال" srcDoc={preview} sandbox="" className="bg-white shadow-md block" style={{ width: s.paperWidth === 58 ? 220 : 302, height: 560, border: 0 }} />
            : <div className="w-[302px] h-[560px] grid place-items-center"><Spinner label="" /></div>}
        </div>
      </div>
      <SaveBar count={changed} busy={busy} onSave={save} onDiscard={() => setS(saved)} />
    </div>
  )
}

// ======================= printer =======================
function PrinterSection() {
  const [s, setS] = useState<Settings | null>(null)
  const [printers, setPrinters] = useState<{ name: string; displayName: string; isDefault: boolean }[] | null>(null)
  const [testing, setTesting] = useState(false)
  const loadPrinters = () => api.printers().then(setPrinters).catch((e) => toast.error(e.message))
  useEffect(() => { api.settings().then(setS).catch((e) => toast.error(e.message)); loadPrinters() }, [])
  if (!s || !printers) return <Spinner />

  const choose = async (printerName: string) => {
    setS({ ...s, printerName })
    try { await api.saveSettings({ printerName }); toast.ok('تم اختيار الطابعة') } catch (e) { toast.error((e as Error).message) }
  }
  const test = async () => {
    setTesting(true)
    try { await api.testPrint(); toast.ok('تم إرسال صفحة التجربة للطابعة') } catch (e) { toast.error((e as Error).message) } finally { setTesting(false) }
  }
  const options = [{ name: '', displayName: 'الطابعة الافتراضية للجهاز', isDefault: false }, ...printers]

  return (
    <>
      <Card title="اختر طابعة الإيصالات" action={<Button variant="ghost" onClick={loadPrinters}>تحديث القائمة</Button>}>
        {printers.length === 0 && <p className="text-danger font-bold mb-3">لا توجد طابعات مثبتة. ثبّت تعريف طابعة الإيصالات على ويندوز ثم اضغط «تحديث القائمة».</p>}
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="الطابعة">
          {options.map((p) => {
            const on = s.printerName === p.name
            return (
              <button key={p.name || 'default'} role="radio" aria-checked={on} onClick={() => choose(p.name)}
                className={`text-right rounded-xl border-2 px-4 py-3 flex items-center gap-3 ${on ? 'border-brand bg-brand-soft' : 'border-line hover:border-brand'}`}>
                <span className={`w-5 h-5 rounded-full border-2 grid place-items-center ${on ? 'border-brand' : 'border-muted'}`}>{on && <span className="w-2.5 h-2.5 rounded-full bg-brand" />}</span>
                <span className="font-bold text-lg flex-1">{p.displayName}</span>
                {p.isDefault && <span className="text-sm text-muted">افتراضية في ويندوز</span>}
              </button>
            )
          })}
        </div>
      </Card>
      <Card title="تذكرة المطبخ" sub="تُطبع بعد إيصال العميل: الأصناف والإضافات والملاحظة فقط، بدون أسعار."
        action={<Switch checked={s.kitchenTicket} label="طباعة تذكرة المطبخ" onChange={async (v) => { setS({ ...s, kitchenTicket: v }); try { await api.saveSettings({ kitchenTicket: v }); toast.ok(v ? 'تم تفعيل تذكرة المطبخ' : 'تم إيقاف تذكرة المطبخ') } catch (e) { toast.error((e as Error).message) } }} />}>
        {s.kitchenTicket ? (
          <label className="block"><span className="block font-bold mb-1">طابعة المطبخ</span>
            <select value={s.kitchenPrinterName} onChange={async (e) => { const v = e.target.value; setS({ ...s, kitchenPrinterName: v }); try { await api.saveSettings({ kitchenPrinterName: v }); toast.ok('تم الحفظ') } catch (err) { toast.error((err as Error).message) } }}
              className="w-full p-3 rounded-xl border-2 border-line bg-surface text-lg">
              <option value="">نفس طابعة الإيصال</option>
              {printers.map((p) => <option key={p.name} value={p.name}>{p.displayName}</option>)}
            </select></label>
        ) : <p className="text-muted">متوقفة — سيُطبع إيصال العميل فقط.</p>}
      </Card>
      <Card title="جرّب الطابعة" sub="يطبع إيصالاً تجريبياً للتأكد من الاتصال وعرض الورق.">
        <Button size="lg" disabled={testing} onClick={test}><span className="flex items-center gap-2"><Icon.print />{testing ? 'جاري الطباعة…' : 'طباعة تجربة'}</span></Button>
      </Card>
    </>
  )
}

// ======================= backup =======================
function BackupSection() {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.backupInfo>> | null>(null)
  const [busy, setBusy] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const load = () => api.backupInfo().then(setInfo).catch((e) => toast.error(e.message))
  useEffect(() => { load() }, [])
  const run = async (fn: () => Promise<unknown>, okText?: string) => {
    setBusy(true)
    try { const r = await fn(); if (okText && r) toast.ok(okText); load() } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  if (!info) return <Spinner />
  return (
    <>
      <Card title="النسخ التلقائي" sub="نسخة كل يوم تلقائياً، ويحتفظ البرنامج بآخر 30 نسخة.">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 mb-4">
          <dt className="text-muted">المجلد</dt><dd className="font-bold break-all" dir="ltr" style={{ textAlign: 'right' }}>{info.dir}</dd>
          <dt className="text-muted">آخر نسخة</dt><dd className="font-bold tabular">{info.lastBackupDate || 'لم تتم بعد'}</dd>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button size="lg" disabled={busy} onClick={() => run(api.backupNow, 'تم حفظ نسخة احتياطية')}>نسخة احتياطية الآن</Button>
          <Button size="lg" variant="ghost" disabled={busy} onClick={() => run(api.backupChooseDir, 'تم تغيير المجلد')}>تغيير المجلد</Button>
          <Button size="lg" variant="ghost" disabled={busy} onClick={() => run(api.backupOpenFolder)}>فتح المجلد</Button>
        </div>
        <p className="text-sm text-muted mt-3">الأفضل اختيار فلاشة أو هارد خارجي، حتى تبقى بياناتك لو حصل عطل في الجهاز.</p>
      </Card>
      <Card title="أحدث النسخ">
        {info.backups.length === 0 ? <p className="text-muted">لا توجد نسخ بعد</p> : (
          <ul className="divide-y divide-line">
            {info.backups.map((b) => (
              <li key={b.name} className="flex justify-between py-2"><span dir="ltr" className="tabular">{b.name}</span><span className="text-muted tabular">{Math.max(1, Math.round(b.size / 1024))} KB</span></li>
            ))}
          </ul>
        )}
      </Card>
      {info.resetBackups.length > 0 && (
        <Card title="نسخ قبل مسح البيانات" sub="محفوظة دائماً ولا تُحذف تلقائياً. لاسترجاع واحدة منها اضغط «اختيار نسخة للاسترجاع» واختر الملف.">
          <ul className="divide-y divide-line">
            {info.resetBackups.map((b) => (
              <li key={b.name} className="flex justify-between py-2"><span dir="ltr" className="tabular">{b.name}</span><span className="text-muted tabular">{Math.max(1, Math.round(b.size / 1024))} KB</span></li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="استرجاع نسخة" sub="يستبدل كل البيانات الحالية بنسخة قديمة. يحفظ البرنامج نسخة من بياناتك الحالية أولاً.">
        <Button size="lg" variant="danger" disabled={busy} onClick={() => run(api.backupRestore)}>اختيار نسخة للاسترجاع…</Button>
      </Card>
      <section className="rounded-2xl border-2 border-danger/40 bg-danger-soft/40 p-5 mb-5">
        <h3 className="text-xl font-extrabold text-danger flex items-center gap-2"><Icon.warn />مسح بيانات التجربة</h3>
        <p className="mt-1 mb-4">
          يمسح كل الطلبات والورديات والمصروفات وحركات المخزن وسجل العمليات، لتبدأ بالطلبات الحقيقية من رقم 1.
          <br /><span className="text-muted">الأسعار والموظفون وإعدادات المحل والطابعات وأصناف المخزن تبقى كما هي. يحفظ البرنامج نسخة احتياطية أولاً لا تُحذف أبداً (koshary-before-reset).</span>
        </p>
        <Button size="lg" variant="danger" disabled={busy} onClick={() => setResetOpen(true)}>مسح كل البيانات…</Button>
      </section>
      {resetOpen && <ResetDataDialog onClose={() => setResetOpen(false)} />}
    </>
  )
}

function ResetDataDialog({ onClose }: { onClose: () => void }) {
  const [pin, setPin] = useState('')
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = pin.length === 4 && word.trim() === RESET_CONFIRM_WORD
  const submit = async () => {
    if (!ready || busy) return
    setBusy(true)
    try {
      const r = await api.resetData(pin, word.trim())
      toast.ok(`تم مسح البيانات. النسخة الاحتياطية: ${r.backup}`)
      // shifts and order numbers changed underneath every screen; reload from scratch (the login session is kept)
      setTimeout(() => window.location.reload(), 1200)
    } catch (e) { toast.error((e as Error).message); setPin(''); setBusy(false) }
  }
  return (
    <Modal title="مسح كل البيانات" onClose={busy ? undefined : onClose}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <p className="rounded-xl bg-danger-soft text-danger font-bold px-4 py-3">
          سيتم مسح كل الطلبات والورديات والمصروفات وحركات المخزن. لا يمكن التراجع إلا باسترجاع النسخة الاحتياطية.
        </p>
        <label className="flex flex-col gap-1"><span className="font-bold">رقمك السري</span>
          <input autoFocus type="password" inputMode="numeric" maxLength={4} value={pin} disabled={busy} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            className="text-2xl p-3 rounded-xl border-2 border-line focus:border-brand outline-none tabular text-center" dir="ltr" /></label>
        <label className="flex flex-col gap-1"><span className="font-bold">اكتب «{RESET_CONFIRM_WORD}» للتأكيد</span>
          <input value={word} maxLength={20} disabled={busy} onChange={(e) => setWord(e.target.value)} className={field} /></label>
        <div className="flex gap-2">
          <Button type="submit" variant="danger" size="lg" className="flex-1" disabled={!ready || busy}>{busy ? 'جاري المسح…' : 'مسح كل البيانات'}</Button>
          <Button type="button" variant="ghost" size="lg" disabled={busy} onClick={onClose}>إلغاء</Button>
        </div>
      </form>
    </Modal>
  )
}
