import { useCallback, useEffect, useMemo, useState } from 'react'
import type { OrderType, Settings, Shift, User } from '@shared/types'
import { computeTotals, formatAmount, lineTotal } from '@shared/pricing'
import { addLine, removeLine, setQty, toggleAddon, type CartState } from '@shared/cart'
import { api, type Menu } from '../api'
import { Button, Spinner, toast } from '../components/ui'
import PayDialog from './PayDialog'
import OrdersDialog from './OrdersDialog'
import CloseShiftDialog from './CloseShiftDialog'
import SettingsDialog from './SettingsDialog'
import ReportsDialog from './ReportsDialog'

const EMPTY: CartState = { lines: [], selected: null }

export default function Cashier({ user, shift, onShiftClosed, onLogout }: { user: User; shift: Shift; onShiftClosed: () => void; onLogout: () => void }) {
  const [menu, setMenu] = useState<Menu | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loadError, setLoadError] = useState('')
  const [cart, setCart] = useState<CartState>(EMPTY)
  const [type, setType] = useState<OrderType>('takeaway')
  const [dialog, setDialog] = useState<null | 'pay' | 'orders' | 'close' | 'settings' | 'reports'>(null)

  const load = useCallback(async () => {
    setLoadError('')
    try { const [m, s] = await Promise.all([api.menu(), api.settings()]); setMenu(m); setSettings(s) }
    catch (e) { setLoadError((e as Error).message) }
  }, [])
  useEffect(() => { load() }, [load])

  const totals = useMemo(() => computeTotals(cart.lines, { taxPct: settings?.taxPct ?? 0, servicePct: settings?.servicePct ?? 0 }), [cart.lines, settings])
  const selectedLine = cart.lines.find((l) => l.key === cart.selected)

  // keyboard shortcuts: 1-4 sizes, Enter pay, Delete remove selected, +/- qty
  useEffect(() => {
    if (dialog || !menu) return
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      const n = Number(e.key)
      if (n >= 1 && n <= menu.sizes.length) {
        const s = menu.sizes[n - 1]
        setCart((c) => addLine(c, { kind: 'koshary', refId: s.id, name: s.name, unitPrice: s.price }))
      } else if (e.key === 'Enter' && cart.lines.length) { e.preventDefault(); setDialog('pay') }
      else if (e.key === 'Delete' && cart.selected) setCart((c) => removeLine(c, c.selected!))
      else if ((e.key === '+' || e.key === '=') && selectedLine) setCart((c) => setQty(c, selectedLine.key, selectedLine.qty + 1))
      else if (e.key === '-' && selectedLine) setCart((c) => setQty(c, selectedLine.key, selectedLine.qty - 1))
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [dialog, menu, cart, selectedLine])

  const onPaid = (dailyNo: number) => {
    setCart(EMPTY); setType('takeaway'); setDialog(null)
    toast.ok(`تم حفظ الطلب رقم ${dailyNo}`)
  }

  return (
    <div className="h-full flex flex-col">
      <header className="flex items-center gap-3 px-5 py-3 bg-surface border-b border-line">
        <h1 className="text-2xl font-extrabold text-brand ml-auto">{settings?.shopName ?? 'كشري'}</h1>
        <span className="text-muted">الكاشير: <b className="text-ink">{user.name}</b></span>
        <span className="text-muted hidden xl:inline">· وردية #{shift.id} من {shift.openedAt.slice(11, 16)}</span>
        <Button variant="ghost" onClick={() => setDialog('orders')}>{user.role === 'admin' ? 'الطلبات' : 'طلبات اليوم'}</Button>
        {user.role === 'admin' && <Button variant="ghost" onClick={() => setDialog('reports')}>التقارير</Button>}
        {user.role === 'admin' && <Button variant="ghost" onClick={() => setDialog('settings')}>الإعدادات</Button>}
        <Button variant="ghost" onClick={() => setDialog('close')}>إغلاق الوردية</Button>
        <Button variant="ghost" onClick={onLogout}>خروج</Button>
      </header>

      <div className="flex-1 min-h-0 flex">
        {/* menu */}
        <section className="flex-1 min-w-0 overflow-auto p-5 flex flex-col gap-6" aria-label="القائمة">
          {loadError ? (
            <div className="m-auto text-center flex flex-col gap-4 items-center">
              <p className="text-danger text-xl font-bold">تعذر تحميل القائمة: {loadError}</p>
              <Button onClick={load}>إعادة المحاولة</Button>
            </div>
          ) : !menu ? <Spinner /> : (
            <>
              <div>
                <h2 className="text-lg font-bold text-muted mb-3">كشري — اختر الحجم</h2>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {menu.sizes.map((s, i) => (
                    <button key={s.id} onClick={() => setCart((c) => addLine(c, { kind: 'koshary', refId: s.id, name: s.name, unitPrice: s.price }))}
                      className="relative h-36 rounded-2xl bg-brand text-white shadow-md hover:bg-brand-dark active:scale-[.97] transition flex flex-col items-center justify-center gap-1">
                      <span className="absolute top-2 right-3 text-sm opacity-70 tabular" aria-hidden>{i + 1}</span>
                      <span className="text-3xl font-extrabold">{s.name}</span>
                      <span className="text-2xl font-bold tabular">{formatAmount(s.price)} ج.م</span>
                    </button>
                  ))}
                </div>
              </div>

              {menu.addons.length > 0 && (
                <div>
                  <h2 className="text-lg font-bold text-muted mb-3">
                    الإضافات {selectedLine?.kind === 'koshary' ? <>— على <span className="text-ink">كشري {selectedLine.name}</span></> : <span className="text-sm">(اختر طبق كشري أولاً)</span>}
                  </h2>
                  <div className="flex flex-wrap gap-3">
                    {menu.addons.map((a) => {
                      const on = selectedLine?.addons.some((x) => x.id === a.id) ?? false
                      const disabled = selectedLine?.kind !== 'koshary'
                      return (
                        <button key={a.id} disabled={disabled} aria-pressed={on}
                          onClick={() => setCart((c) => toggleAddon(c, { id: a.id, name: a.name, price: a.price }))}
                          className={`px-5 py-4 rounded-xl border-2 text-xl font-bold transition disabled:opacity-40
                            ${on ? 'bg-lentil border-lentil text-white' : 'bg-surface border-line hover:border-lentil'}`}>
                          {on ? '✓ ' : '+ '}{a.name} <span className="tabular text-base opacity-80">{a.price ? formatAmount(a.price) : 'مجاناً'}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {menu.items.length > 0 && (
                <div>
                  <h2 className="text-lg font-bold text-muted mb-3">أصناف أخرى</h2>
                  <div className="grid grid-cols-3 lg:grid-cols-5 gap-3">
                    {menu.items.map((it) => (
                      <button key={it.id} onClick={() => setCart((c) => addLine(c, { kind: 'item', refId: it.id, name: it.name, unitPrice: it.price }))}
                        className="h-24 rounded-xl bg-surface border-2 border-line hover:border-brand active:scale-[.97] transition flex flex-col items-center justify-center">
                        <span className="text-xl font-bold">{it.name}</span>
                        <span className="tabular text-muted">{formatAmount(it.price)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* cart */}
        <aside className="w-[400px] shrink-0 bg-surface border-r border-line flex flex-col" aria-label="الطلب الحالي">
          <div className="p-4 border-b border-line grid grid-cols-2 gap-2" role="radiogroup" aria-label="نوع الطلب">
            {([['takeaway', 'تيك أواي'], ['dine_in', 'صالة']] as const).map(([v, label]) => (
              <button key={v} role="radio" aria-checked={type === v} onClick={() => setType(v)}
                className={`py-3 rounded-xl text-xl font-bold border-2 ${type === v ? 'bg-ink text-white border-ink' : 'border-line'}`}>{label}</button>
            ))}
          </div>

          <ul className="flex-1 overflow-auto p-3 flex flex-col gap-2">
            {cart.lines.length === 0 && (
              <li className="m-auto text-center text-muted text-lg px-6">
                <div className="text-5xl mb-2" aria-hidden>🧾</div>
                اضغط على حجم الكشري لبدء الطلب
                <div className="text-sm mt-2">اختصارات: 1-4 للأحجام · Enter للدفع</div>
              </li>
            )}
            {cart.lines.map((l) => {
              const sel = l.key === cart.selected
              return (
                <li key={l.key} onClick={() => setCart((c) => ({ ...c, selected: l.key }))}
                  className={`rounded-xl border-2 p-3 cursor-pointer ${sel ? 'border-brand bg-brand-soft' : 'border-line'}`}>
                  <div className="flex items-start gap-2">
                    <div className="flex-1">
                      <div className="text-lg font-bold">{l.kind === 'koshary' ? `كشري ${l.name}` : l.name}</div>
                      {l.addons.length > 0 && <div className="text-sm text-lentil">{l.addons.map((a) => `+ ${a.name}`).join('  ')}</div>}
                    </div>
                    <div className="text-lg font-bold tabular">{formatAmount(lineTotal(l))}</div>
                  </div>
                  <div className="flex items-center gap-2 mt-2">
                    <button aria-label="تقليل" onClick={(e) => { e.stopPropagation(); setCart((c) => setQty(c, l.key, l.qty - 1)) }}
                      className="w-10 h-10 rounded-lg border-2 border-line text-2xl font-bold bg-surface">−</button>
                    <span className="w-8 text-center text-xl font-bold tabular">{l.qty}</span>
                    <button aria-label="زيادة" onClick={(e) => { e.stopPropagation(); setCart((c) => setQty(c, l.key, l.qty + 1)) }}
                      className="w-10 h-10 rounded-lg border-2 border-line text-2xl font-bold bg-surface">+</button>
                    <button onClick={(e) => { e.stopPropagation(); setCart((c) => removeLine(c, l.key)) }}
                      className="mr-auto text-danger font-bold px-3 py-2 rounded-lg hover:bg-danger-soft">حذف</button>
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="border-t border-line p-4 flex flex-col gap-2">
            {(totals.service > 0 || totals.tax > 0) && (
              <div className="text-muted flex flex-col gap-1">
                <div className="flex justify-between"><span>المجموع</span><span className="tabular">{formatAmount(totals.subtotal)}</span></div>
                {totals.service > 0 && <div className="flex justify-between"><span>خدمة {settings?.servicePct}%</span><span className="tabular">{formatAmount(totals.service)}</span></div>}
                {totals.tax > 0 && <div className="flex justify-between"><span>ضريبة {settings?.taxPct}%</span><span className="tabular">{formatAmount(totals.tax)}</span></div>}
              </div>
            )}
            <div className="flex justify-between items-baseline text-3xl font-extrabold">
              <span>الإجمالي</span><span className="tabular">{formatAmount(totals.total)} <span className="text-xl">ج.م</span></span>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" size="lg" disabled={!cart.lines.length} onClick={() => setCart(EMPTY)}>مسح</Button>
              <Button variant="ok" size="xl" className="flex-1" disabled={!cart.lines.length} onClick={() => setDialog('pay')}>دفع</Button>
            </div>
          </div>
        </aside>
      </div>

      {dialog === 'pay' && <PayDialog cart={cart.lines} type={type} total={totals.total} onClose={() => setDialog(null)} onPaid={onPaid} />}
      {dialog === 'orders' && <OrdersDialog isAdmin={user.role === 'admin'} onClose={() => setDialog(null)} />}
      {dialog === 'reports' && <ReportsDialog onClose={() => setDialog(null)} />}
      {dialog === 'close' && <CloseShiftDialog onClose={() => setDialog(null)} onClosed={onShiftClosed} />}
      {dialog === 'settings' && <SettingsDialog onClose={() => { setDialog(null); load() }} />}
    </div>
  )
}
