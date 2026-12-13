import { useEffect, useState } from 'react'
import type { Expense } from '@shared/types'
import { formatAmount } from '@shared/pricing'
import { api } from '../api'
import { Modal } from '../components/ui'
import { ExpenseForm } from '../components/forms'

export default function ExpenseDialog({ isAdmin, onClose }: { isAdmin: boolean; onClose: () => void }) {
  const [mine, setMine] = useState<Expense[]>([])
  const load = () => { api.shiftExpenses().then(setMine).catch(() => {}) }
  useEffect(load, [])
  const total = mine.reduce((a, e) => a + e.amount, 0)
  return (
    <Modal title="تسجيل مصروف" onClose={onClose} width="max-w-2xl">
      {/* at the till, money almost always comes out of the drawer */}
      <ExpenseForm isAdmin={isAdmin} onSaved={load} drawerDefault />
      {mine.length > 0 && (
        <div className="mt-6">
          <h3 className="font-extrabold mb-2">مصروفات الوردية الحالية · <span className="tabular">{formatAmount(total)} ج.م</span></h3>
          <ul className="divide-y divide-line">
            {mine.map((e) => (
              <li key={e.id} className="py-2 flex gap-3"><b className="flex-1">{e.categoryName}<span className="text-muted font-normal">{e.note ? ` — ${e.note}` : ''}</span></b><span className="tabular font-bold">{formatAmount(e.amount)}</span></li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  )
}
