import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Order, OrderType, Settings, Shift, User } from '@shared/types'
import { computeTotals, formatAmount, lineTotal } from '@shared/pricing'
import { addLine, removeLine, setQty, tapAddon, toggleAddon, type CartState, type KeyedLine } from '@shared/cart'
import { api, type Menu } from '../api'
import { Button, Icon, Spinner } from '../components/ui'
import PayDialog from './PayDialog'
import OrdersDialog from './OrdersDialog'
import CloseShiftDialog from './CloseShiftDialog'
import AdminPage from './AdminPage'
import ExpenseDialog from './ExpenseDialog'
import StockDialog from './StockDialog'

const EMPTY: CartState = { lines: [], selected: null }
const lineTitle = (l: KeyedLine) => (l.kind === 'koshary' ? `كشري ${l.name}` : l.name)

export default function Cashier({ user, shift, onLogout }: { user: User; shift: Shift; onLogout: () => void }) {
  const [menu, setMenu] = useState<Menu | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loadError, setLoadError] = useState('')
  const [cart, setCart] = useState<CartState>(EMPTY)
  const [type, setType] = useState<OrderType>('takeaway')
  const [nextNo, setNextNo] = useState<number | null>(null)
  const [dialog, setDialog] = useState<null | 'pay' | 'orders' | 'close' | 'admin' | 'expense' | 'stock'>(null)
  const [lowStock, setLowStock] = useState(0)
  const [undo, setUndo] = useState<{ text: string; state: CartState } | null>(null)
  const undoTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const isAdmin = user.role === 'admin'

  const load = useCallback(async () => {
    setLoadError('')
    try { const [m, s] = await Promise.all([api.menu(), api.settings()]); setMenu(m); setSettings(s) }
    catch (e) { setLoadError((e as Error).message) }
  }, [])
  const refreshNext = useCallback(() => { api.nextNumber().then(setNextNo).catch(() => {}) }, [])
  const refreshStock = useCallback(() => { if (!isAdmin) return; api.stockItems().then((l) => setLowStock(l.filter((i) => i.low).length)).catch(() => {}) }, [isAdmin])
  useEffect(() => { load(); refreshNext(); refreshStock() }, [load, refreshNext, refreshStock])

  // the delivery fee depends on the area, which is picked in the pay dialog
  const totalFor = useCallback((deliveryFee: number) =>
    computeTotals(cart.lines, { taxPct: settings?.taxPct ?? 0, servicePct: settings?.servicePct ?? 0 }, { type, deliveryFee }), [cart.lines, settings, type])
  const totals = useMemo(() => totalFor(0), [totalFor])
  const isDelivery = type === 'delivery'
  const selected = cart.lines.find((l) => l.key === cart.selected)
  const itemCount = cart.lines.reduce((a, l) => a + l.qty, 0)

  /** Destructive cart changes keep the previous cart for a few seconds so they can be undone. */
  const destructive = (text: string, next: (c: CartState) => CartState) => {
    const result = next(cart)
    afterDestructive.current = result
    setUndo({ text, state: cart })
    clearTimeout(undoTimer.current)
    undoTimer.current = setTimeout(() => setUndo(null), 6000)
    setCart(result)
  }
  // any other change to the cart after a delete makes the undo snapshot stale -> drop it
  const afterDestructive = useRef<CartState | null>(null)
  useEffect(() => { if (undo && cart !== afterDestructive.current) setUndo(null) }, [cart, undo])
  useEffect(() => () => clearTimeout(undoTimer.current), [])
  const doUndo = () => { if (undo) { setCart(undo.state); setUndo(null); clearTimeout(undoTimer.current) } }

  const addSize = (s: Menu['sizes'][number]) => setCart((c) => addLine(c, { kind: 'koshary', refId: s.id, name: s.name, unitPrice: s.price }))

  // keyboard: 1-4 sizes, Enter pay, Delete remove selected, +/- qty, Ctrl+Z undo
  useEffect(() => {
    if (dialog || !menu) return
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); return }
      const n = Number(e.key)
      if (n >= 1 && n <= menu.sizes.length) addSize(menu.sizes[n - 1])
      else if (e.key === 'Enter' && cart.lines.length) { e.preventDefault(); setDialog('pay') }
      else if (e.key === 'Delete' && selected) destructive(`تم حذف ${lineTitle(selected)}`, (c) => removeLine(c, selected.key))
      else if ((e.key === '+' || e.key === '=') && selected) setCart((c) => setQty(c, selected.key, selected.qty + 1))
      else if (e.key === '-' && selected) setCart((c) => setQty(c, selected.key, selected.qty - 1))
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const onPaid = (o: Order) => {
    setCart(EMPTY); setType('takeaway'); setUndo(null)
    setNextNo(o.dailyNo + 1)
  }

  if (dialog === 'admin') return <AdminPage user={user} onClose={() => { setDialog(null); load(); refreshNext(); refreshStock() }} />

  return (
    <div className="h-full flex flex-col">
      <header className="flex items-center gap-3 px-5 py-2.5 bg-surface border-b border-line">
        <h1 className="text-2xl font-extrabold text-brand">{settings?.shopName ?? 'كشري'}</h1>
        {nextNo !== null && (
          <span className="rounded-full bg-brand-soft text-brand-dark px-4 py-1 font-extrabold" title="رقم الطلب القادم">
            الطلب التالي <span className="tabular">#{nextNo}</span>
          </span>
        )}
        <span className="text-muted mr-auto">الكاشير: <b className="text-ink">{user.name}</b><span className="hidden xl:inline"> · وردية من {shift.openedAt.slice(11, 16)}</span></span>
        <Button variant="ghost" onClick={() => setDialog('orders')}>طلبات اليوم</Button>
        <Button variant="ghost" onClick={() => setDialog('expense')}>مصروف</Button>
        {isAdmin && (
          <Button variant="ghost" onClick={() => setDialog('stock')} className="relative">المخزن
            {lowStock > 0 && <span className="absolute -top-2 -left-2 min-w-6 h-6 px-1 rounded-full bg-danger text-white text-sm grid place-items-center tabular" aria-label={`${lowStock} أصناف ناقصة`}>{lowStock}</span>}
          </Button>
        )}
        {isAdmin && <Button onClick={() => setDialog('admin')}>لوحة المدير</Button>}
        {/* D1: leaving always counts the till and closes the shift */}
        <Button variant="ghost" onClick={() => setDialog('close')}>إنهاء الوردية وخروج</Button>
      </header>

      <div className="flex-1 min-h-0 flex">
        {/* ---------------- menu ---------------- */}
        <section className="flex-1 min-w-0 overflow-auto p-5 flex flex-col gap-5" aria-label="القائمة">
          {loadError ? (
            <div className="m-auto text-center flex flex-col gap-4 items-center">
              <p className="text-danger text-xl font-bold">تعذر تحميل القائمة: {loadError}</p>
              <Button onClick={load}>إعادة المحاولة</Button>
            </div>
          ) : !menu ? <Spinner /> : (
            <>
              <div>
                <h2 className="text-lg font-bold text-muted mb-3">1. اختر حجم الكشري</h2>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {menu.sizes.map((s, i) => {
                    const inCart = cart.lines.filter((l) => l.kind === 'koshary' && l.refId === s.id).reduce((a, l) => a + l.qty, 0)
                    return (
                      <button key={s.id} onClick={() => addSize(s)}
                        className="relative h-32 rounded-2xl bg-brand text-white shadow-md hover:bg-brand-dark active:scale-[.97] transition flex flex-col items-center justify-center gap-1">
                        <kbd className="absolute top-2 right-3 text-xs opacity-70 tabular font-sans" aria-hidden>{i + 1}</kbd>
                        {inCart > 0 && <span className="absolute top-2 left-2 min-w-8 h-8 px-2 rounded-full bg-white text-brand font-extrabold grid place-items-center tabular" aria-label={`${inCart} في الطلب`}>{inCart}</span>}
                        <span className="text-3xl font-extrabold">{s.name}</span>
                        <span className="text-2xl font-bold tabular">{formatAmount(s.price)} ج.م</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {menu.addons.length > 0 && (
                <div className={`rounded-2xl border-2 p-4 transition ${selected?.kind === 'koshary' ? 'border-lentil bg-surface' : 'border-line'}`}>
                  <h2 className="text-lg font-bold mb-3 flex items-center gap-2 flex-wrap">
                    <span className="text-muted">2. {settings?.addonsTitle ?? 'الإضافات'}</span>
                    {selected?.kind === 'koshary'
                      ? <span className="rounded-full bg-lentil text-white px-3 py-0.5 text-base">لـ {lineTitle(selected)}{selected.qty > 1 ? ` ×${selected.qty}` : ''}</span>
                      : <span className="text-muted text-base font-normal">— تتباع لوحدها، أو اختار طبق كشري من الطلب لإضافتها عليه</span>}
                  </h2>
                  <div className="flex flex-wrap gap-3">
                    {menu.addons.map((a) => {
                      const on = selected?.kind === 'koshary' && selected.addons.some((x) => x.id === a.id)
                      return (
                        <button key={a.id} aria-pressed={on}
                          onClick={() => setCart((c) => tapAddon(c, { id: a.id, name: a.name, price: a.price }))}
                          className={`px-5 py-3.5 rounded-xl border-2 text-xl font-bold transition disabled:opacity-40 flex items-center gap-2
                            ${on ? 'bg-lentil border-lentil text-white' : 'bg-surface border-line hover:border-lentil'}`}>
                          {on ? <Icon.check /> : <Icon.plus />}
                          {a.name} <span className="tabular text-base opacity-80">{a.price ? formatAmount(a.price) : 'مجاناً'}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {menu.items.length > 0 && (
                <div>
                  <h2 className="text-lg font-bold text-muted mb-3">{settings?.itemsTitle ?? 'أصناف أخرى'}</h2>
                  <div className="grid grid-cols-3 lg:grid-cols-5 gap-3">
                    {menu.items.map((it) => (
                      <button key={it.id} onClick={() => setCart((c) => addLine(c, { kind: 'item', refId: it.id, name: it.name, unitPrice: it.price }))}
                        className="h-20 rounded-xl bg-surface border-2 border-line hover:border-brand active:scale-[.97] transition flex flex-col items-center justify-center">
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

        {/* ---------------- cart ---------------- */}
        <aside className="w-[420px] shrink-0 bg-surface border-r border-line flex flex-col" aria-label="الطلب الحالي">
          <div className="p-3 border-b border-line grid grid-cols-3 gap-2" role="radiogroup" aria-label="نوع الطلب">
            {([['takeaway', 'تيك أواي'], ['dine_in', 'صالة'], ['delivery', 'توصيل']] as const).map(([v, label]) => (
              <button key={v} role="radio" aria-checked={type === v} onClick={() => setType(v)}
                className={`py-2.5 rounded-xl text-xl font-bold border-2 ${type === v ? 'bg-ink text-white border-ink' : 'border-line'}`}>{label}</button>
            ))}
          </div>

          <ul className="flex-1 overflow-auto p-2 flex flex-col gap-1.5">
            {cart.lines.length === 0 && (
              <li className="m-auto text-center text-muted text-lg px-6">
                <div className="text-5xl mb-2" aria-hidden>🧾</div>
                اضغط على حجم الكشري لبدء الطلب
                <div className="text-sm mt-2">اختصارات: <kbd>1</kbd>–<kbd>4</kbd> للأحجام · <kbd>Enter</kbd> للدفع</div>
              </li>
            )}
            {cart.lines.map((l) => {
              const sel = l.key === cart.selected
              return (
                <li key={l.key} onClick={() => setCart((c) => ({ ...c, selected: c.selected === l.key ? null : l.key }))} aria-current={sel}
                  className={`rounded-xl border-2 px-3 py-2 cursor-pointer flex items-center gap-2 ${sel ? 'border-brand bg-brand-soft' : 'border-transparent hover:bg-bg'}`}>
                  <div className="flex-1 min-w-0">
                    <div className="text-lg font-bold leading-tight truncate">{lineTitle(l)}</div>
                    {l.addons.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {l.addons.map((a) => (
                          <button key={a.id} title="إزالة الإضافة" aria-label={`إزالة ${a.name}`}
                            onClick={(e) => { e.stopPropagation(); setCart((c) => toggleAddon({ ...c, selected: l.key }, a)) }}
                            className="text-xs font-bold rounded-full bg-lentil/15 text-lentil px-2 py-0.5 flex items-center gap-1 hover:bg-lentil hover:text-white">
                            {a.name}<Icon.x className="w-3 h-3" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button aria-label="تقليل" onClick={() => setCart((c) => setQty(c, l.key, l.qty - 1))} disabled={l.qty <= 1}
                      className="w-9 h-9 rounded-lg border-2 border-line text-xl font-bold bg-surface disabled:opacity-30">−</button>
                    <span className="w-7 text-center text-lg font-extrabold tabular">{l.qty}</span>
                    <button aria-label="زيادة" onClick={() => setCart((c) => setQty(c, l.key, l.qty + 1))}
                      className="w-9 h-9 rounded-lg border-2 border-line text-xl font-bold bg-surface">+</button>
                  </div>
                  <div className="w-14 text-left text-lg font-extrabold tabular">{formatAmount(lineTotal(l))}</div>
                  <button aria-label={`حذف ${lineTitle(l)}`} onClick={(e) => { e.stopPropagation(); destructive(`تم حذف ${lineTitle(l)}`, (c) => removeLine(c, l.key)) }}
                    className="w-9 h-9 rounded-lg grid place-items-center text-muted hover:text-danger hover:bg-danger-soft"><Icon.trash /></button>
                </li>
              )
            })}
          </ul>

          {undo && (
            <div className="mx-3 mb-2 rounded-xl bg-ink text-white px-4 py-2 flex items-center gap-3" role="status">
              <span className="flex-1">{undo.text}</span>
              <button onClick={doUndo} className="font-extrabold flex items-center gap-1 text-brand-soft hover:text-white"><Icon.undo />تراجع</button>
            </div>
          )}

          <div className="border-t border-line p-3 flex flex-col gap-2">
            {(totals.service > 0 || totals.tax > 0 || (isDelivery && cart.lines.length > 0)) && (
              <div className="text-muted flex flex-col gap-0.5">
                <div className="flex justify-between"><span>المجموع</span><span className="tabular">{formatAmount(totals.subtotal)}</span></div>
                {totals.service > 0 && <div className="flex justify-between"><span>خدمة {settings?.servicePct}%</span><span className="tabular">{formatAmount(totals.service)}</span></div>}
                {totals.tax > 0 && <div className="flex justify-between"><span>ضريبة {settings?.taxPct}%</span><span className="tabular">{formatAmount(totals.tax)}</span></div>}
                {isDelivery && <div className="flex justify-between"><span>خدمة التوصيل</span><span>{menu?.areas.length ? 'حسب المنطقة' : 'لا توجد مناطق'}</span></div>}
              </div>
            )}
            <div className="flex justify-between items-baseline">
              <span className="text-2xl font-extrabold">الإجمالي {itemCount > 0 && <span className="text-base text-muted font-bold">({itemCount} صنف)</span>}</span>
              <span className="text-4xl font-extrabold tabular">{formatAmount(totals.total)} <span className="text-xl">ج.م</span></span>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" size="lg" disabled={!cart.lines.length} onClick={() => destructive('تم مسح الطلب', () => EMPTY)}>مسح</Button>
              <Button variant="ok" size="xl" className="flex-1" disabled={!cart.lines.length} onClick={() => setDialog('pay')}>دفع</Button>
            </div>
          </div>
        </aside>
      </div>

      {dialog === 'pay' && <PayDialog cart={cart.lines} type={type} totalFor={(fee) => totalFor(fee).total} areas={menu?.areas ?? []} isAdmin={isAdmin}
        onPaid={onPaid} onClose={() => setDialog(null)} />}
      {dialog === 'orders' && <OrdersDialog isAdmin={false} onClose={() => { setDialog(null); refreshNext() }} />}
      {dialog === 'close' && <CloseShiftDialog onClose={() => setDialog(null)} onClosed={onLogout} />}
      {dialog === 'expense' && <ExpenseDialog isAdmin={isAdmin} onClose={() => setDialog(null)} />}
      {isAdmin && dialog === 'stock' && <StockDialog onClose={() => { setDialog(null); refreshStock() }} />}
    </div>
  )
}

