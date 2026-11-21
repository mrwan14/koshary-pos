import { useEffect, useState } from 'react'
import type { MenuEntry, Settings, User } from '@shared/types'
import { toInputAmount, toPiasters } from '@shared/pricing'
import { api, type Menu } from '../api'
import { Button, Modal, Spinner, toast } from '../components/ui'

type Tab = 'menu' | 'users' | 'shop' | 'printer' | 'backup'
const field = 'p-3 rounded-xl border-2 border-line focus:border-brand outline-none text-lg bg-surface'

export default function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('menu')
  const tabs: [Tab, string][] = [['menu', 'الأسعار والإضافات'], ['users', 'الموظفون'], ['shop', 'بيانات المحل'], ['printer', 'الطابعة'], ['backup', 'النسخ الاحتياطي']]
  return (
    <Modal title="الإعدادات" onClose={onClose} width="max-w-4xl">
      <div className="flex gap-2 mb-5 border-b border-line pb-3" role="tablist">
        {tabs.map(([t, l]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-xl font-bold text-lg ${tab === t ? 'bg-ink text-white' : 'hover:bg-bg'}`}>{l}</button>
        ))}
      </div>
      {tab === 'menu' && <MenuTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'shop' && <ShopTab />}
      {tab === 'printer' && <PrinterTab />}
      {tab === 'backup' && <BackupTab />}
    </Modal>
  )
}

// ---------------- menu ----------------
function MenuTab() {
  const [menu, setMenu] = useState<Menu | null>(null)
  const load = () => api.adminMenu().then(setMenu).catch((e) => toast.error(e.message))
  useEffect(() => { load() }, [])
  if (!menu) return <Spinner />
  return (
    <div className="flex flex-col gap-6">
      <MenuSection title="أحجام الكشري" table="sizes" rows={menu.sizes} onChange={load} canAdd={false} />
      <MenuSection title="الإضافات" table="addons" rows={menu.addons} onChange={load} canAdd />
      <MenuSection title="أصناف أخرى (مشروبات، حلويات…)" table="items" rows={menu.items} onChange={load} canAdd />
    </div>
  )
}

function MenuSection({ title, table, rows, onChange, canAdd }: { title: string; table: 'sizes' | 'addons' | 'items'; rows: MenuEntry[]; onChange: () => void; canAdd: boolean }) {
  return (
    <section>
      <h3 className="text-xl font-extrabold mb-2">{title}</h3>
      <div className="flex flex-col gap-2">
        {rows.length === 0 && <p className="text-muted">لا يوجد شيء بعد</p>}
        {rows.map((r) => <MenuRow key={r.id} table={table} row={r} onSaved={onChange} />)}
        {canAdd && <MenuRow table={table} onSaved={onChange} />}
      </div>
    </section>
  )
}

function MenuRow({ table, row, onSaved }: { table: 'sizes' | 'addons' | 'items'; row?: MenuEntry; onSaved: () => void }) {
  const [name, setName] = useState(row?.name ?? '')
  const [price, setPrice] = useState(row ? toInputAmount(row.price) : '')
  const [busy, setBusy] = useState(false)
  const dirty = !row || name !== row.name || price !== toInputAmount(row.price)

  const save = async (active = row?.active ?? true) => {
    const p = toPiasters(price)
    if (!name.trim()) return toast.error('اكتب الاسم')
    if (p === null) return toast.error('السعر غير صحيح')
    setBusy(true)
    try {
      await api.saveMenu({ table, id: row?.id, name, price: p, active })
      toast.ok('تم الحفظ')
      if (!row) { setName(''); setPrice('') }
      onSaved()
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className={`flex gap-2 items-center ${row && !row.active ? 'opacity-50' : ''}`}>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={row ? '' : 'اسم جديد'} maxLength={60} aria-label="الاسم" className={`${field} flex-1`} />
      <input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ''))} placeholder="السعر" inputMode="decimal" aria-label="السعر" className={`${field} w-32 tabular text-center`} />
      <span className="text-muted">ج.م</span>
      <Button type="submit" disabled={busy || !dirty}>{row ? 'حفظ' : 'إضافة'}</Button>
      {row && <Button type="button" variant="ghost" disabled={busy} onClick={() => save(!row.active)}>{row.active ? 'إيقاف' : 'تفعيل'}</Button>}
    </form>
  )
}

// ---------------- users ----------------
function UsersTab() {
  const [users, setUsers] = useState<User[] | null>(null)
  const load = () => api.users().then(setUsers).catch((e) => toast.error(e.message))
  useEffect(() => { load() }, [])
  if (!users) return <Spinner />
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted mb-2">كل موظف يدخل برقم سري من 4 أرقام مختلف عن الباقين. اترك خانة الرقم فارغة لعدم تغييره.</p>
      {users.map((u) => <UserRow key={u.id} user={u} onSaved={load} />)}
      <UserRow onSaved={load} />
    </div>
  )
}

function UserRow({ user, onSaved }: { user?: User; onSaved: () => void }) {
  const [name, setName] = useState(user?.name ?? '')
  const [role, setRole] = useState<'admin' | 'cashier'>(user?.role ?? 'cashier')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async (active = user?.active ?? true) => {
    if (!name.trim()) return toast.error('اكتب الاسم')
    if (!user && pin.length !== 4) return toast.error('الرقم السري 4 أرقام')
    if (pin && pin.length !== 4) return toast.error('الرقم السري 4 أرقام')
    setBusy(true)
    try {
      await api.saveUser({ id: user?.id, name, role, active, pin: pin || undefined })
      toast.ok('تم الحفظ'); setPin('')
      if (!user) { setName(''); setRole('cashier') }
      onSaved()
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className={`flex gap-2 items-center ${user && !user.active ? 'opacity-50' : ''}`}>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={user ? '' : 'اسم موظف جديد'} maxLength={60} aria-label="الاسم" className={`${field} flex-1`} />
      <select value={role} onChange={(e) => setRole(e.target.value as 'admin' | 'cashier')} aria-label="الصلاحية" className={field}>
        <option value="cashier">كاشير</option><option value="admin">مدير</option>
      </select>
      <input type="password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder={user ? 'رقم جديد' : 'الرقم السري'} inputMode="numeric" aria-label="الرقم السري" dir="ltr" className={`${field} w-32 text-center tabular`} />
      <Button type="submit" disabled={busy}>{user ? 'حفظ' : 'إضافة'}</Button>
      {user && <Button type="button" variant="ghost" disabled={busy} onClick={() => save(!user.active)}>{user.active ? 'إيقاف' : 'تفعيل'}</Button>}
    </form>
  )
}

// ---------------- shop ----------------
function useSettings() {
  const [s, setS] = useState<Settings | null>(null)
  useEffect(() => { api.settings().then(setS).catch((e) => toast.error(e.message)) }, [])
  const save = async (p: Partial<Settings>) => {
    try { setS(await api.saveSettings(p)); toast.ok('تم الحفظ') } catch (e) { toast.error((e as Error).message) }
  }
  return [s, setS, save] as const
}

function ShopTab() {
  const [s, setS, save] = useSettings()
  if (!s) return <Spinner />
  const onLogo = (f: File | undefined) => {
    if (!f) return
    if (f.size > 300_000) return toast.error('حجم الشعار كبير، اختر صورة أقل من 300 كيلوبايت')
    const r = new FileReader()
    r.onload = () => setS({ ...s, logo: String(r.result) })
    r.readAsDataURL(f)
  }
  const text = (k: 'shopName' | 'address' | 'phone' | 'footer', label: string) => (
    <label className="flex flex-col gap-1"><span className="font-bold">{label}</span>
      <input value={s[k]} maxLength={120} onChange={(e) => setS({ ...s, [k]: e.target.value })} className={field} /></label>
  )
  return (
    <form className="grid grid-cols-2 gap-4" onSubmit={(e) => {
      e.preventDefault()
      save({ shopName: s.shopName, address: s.address, phone: s.phone, footer: s.footer, taxPct: s.taxPct, servicePct: s.servicePct, logo: s.logo })
    }}>
      {text('shopName', 'اسم المحل')}{text('phone', 'التليفون')}{text('address', 'العنوان')}{text('footer', 'رسالة أسفل الإيصال')}
      <label className="flex flex-col gap-1"><span className="font-bold">نسبة الخدمة %</span>
        <input type="number" min={0} max={100} step="0.5" value={s.servicePct} onChange={(e) => setS({ ...s, servicePct: Number(e.target.value) })} className={field} /></label>
      <label className="flex flex-col gap-1"><span className="font-bold">نسبة الضريبة %</span>
        <input type="number" min={0} max={100} step="0.5" value={s.taxPct} onChange={(e) => setS({ ...s, taxPct: Number(e.target.value) })} className={field} /></label>
      <div className="col-span-2 flex items-center gap-4">
        <span className="font-bold">الشعار</span>
        {s.logo && <img src={s.logo} alt="الشعار" className="h-16 rounded border border-line" />}
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => onLogo(e.target.files?.[0])} />
        {s.logo && <Button type="button" variant="ghost" onClick={() => setS({ ...s, logo: '' })}>إزالة</Button>}
      </div>
      <Button type="submit" size="lg" className="col-span-2">حفظ</Button>
    </form>
  )
}

// ---------------- printer ----------------
function PrinterTab() {
  const [s, setS, save] = useSettings()
  const [printers, setPrinters] = useState<{ name: string; displayName: string; isDefault: boolean }[] | null>(null)
  const [testing, setTesting] = useState(false)
  const loadPrinters = () => api.printers().then(setPrinters).catch((e) => toast.error(e.message))
  useEffect(() => { loadPrinters() }, [])
  if (!s || !printers) return <Spinner />

  const test = async () => {
    setTesting(true)
    try { await save({ printerName: s.printerName, paperWidth: s.paperWidth }); await api.testPrint(); toast.ok('تم إرسال صفحة التجربة') }
    catch (e) { toast.error((e as Error).message) } finally { setTesting(false) }
  }

  return (
    <div className="flex flex-col gap-4">
      {printers.length === 0 && <p className="text-danger font-bold">لا توجد طابعات مثبتة. ثبّت تعريف طابعة الإيصالات من ويندوز ثم اضغط تحديث.</p>}
      <label className="flex flex-col gap-1"><span className="font-bold">طابعة الإيصالات</span>
        <select value={s.printerName} onChange={(e) => setS({ ...s, printerName: e.target.value })} className={field}>
          <option value="">الطابعة الافتراضية للجهاز</option>
          {printers.map((p) => <option key={p.name} value={p.name}>{p.displayName}{p.isDefault ? ' (افتراضية)' : ''}</option>)}
        </select></label>
      <div className="flex flex-col gap-1"><span className="font-bold">عرض الورق</span>
        <div className="flex gap-2">
          {([80, 58] as const).map((w) => (
            <button key={w} type="button" aria-pressed={s.paperWidth === w} onClick={() => setS({ ...s, paperWidth: w })}
              className={`px-6 py-3 rounded-xl border-2 font-bold text-lg ${s.paperWidth === w ? 'bg-ink text-white border-ink' : 'border-line'}`}>{w} مم</button>
          ))}
        </div></div>
      <div className="flex gap-2">
        <Button size="lg" onClick={() => save({ printerName: s.printerName, paperWidth: s.paperWidth })}>حفظ</Button>
        <Button size="lg" variant="ghost" disabled={testing} onClick={test}>{testing ? 'جاري الطباعة…' : 'طباعة تجربة'}</Button>
        <Button size="lg" variant="ghost" onClick={loadPrinters}>تحديث القائمة</Button>
      </div>
    </div>
  )
}

// ---------------- backup ----------------
function BackupTab() {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.backupInfo>> | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () => api.backupInfo().then(setInfo).catch((e) => toast.error(e.message))
  useEffect(() => { load() }, [])
  const run = async (fn: () => Promise<unknown>, okText?: string) => {
    setBusy(true)
    try { const r = await fn(); if (okText && r) toast.ok(okText); load() } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  if (!info) return <Spinner />
  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted">يحفظ البرنامج نسخة احتياطية تلقائياً مرة كل يوم ويحتفظ بآخر 30 نسخة. يُفضّل اختيار مجلد على فلاشة أو قرص آخر.</p>
      <div className="rounded-xl border-2 border-line p-4 flex flex-col gap-2">
        <div><span className="text-muted">المجلد: </span><b className="break-all" dir="ltr">{info.dir}</b></div>
        <div><span className="text-muted">آخر نسخة تلقائية: </span><b className="tabular">{info.lastBackupDate || 'لم تتم بعد'}</b></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="lg" disabled={busy} onClick={() => run(api.backupNow, 'تم حفظ نسخة احتياطية')}>نسخة احتياطية الآن</Button>
        <Button size="lg" variant="ghost" disabled={busy} onClick={() => run(api.backupChooseDir, 'تم تغيير المجلد')}>تغيير المجلد</Button>
        <Button size="lg" variant="ghost" disabled={busy} onClick={() => run(api.backupOpenFolder)}>فتح المجلد</Button>
        <Button size="lg" variant="danger" disabled={busy} className="mr-auto" onClick={() => run(api.backupRestore)}>استرجاع نسخة…</Button>
      </div>
      <div>
        <h3 className="font-extrabold mb-2">أحدث النسخ</h3>
        {info.backups.length === 0 ? <p className="text-muted">لا توجد نسخ بعد</p> : (
          <ul className="flex flex-col gap-1">
            {info.backups.map((b) => (
              <li key={b.name} className="flex justify-between border-b border-line py-1"><span dir="ltr" className="tabular">{b.name}</span><span className="text-muted tabular">{Math.max(1, Math.round(b.size / 1024))} KB</span></li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
