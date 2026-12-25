import { useEffect, useState } from 'react'
import type { Shift, User } from '@shared/types'
import { api } from './api'
import { Spinner, Toasts, toast } from './components/ui'
import Login from './screens/Login'
import ChangePin from './screens/ChangePin'
import OpenShift from './screens/OpenShift'
import Cashier from './screens/Cashier'
import AdminPage from './screens/AdminPage'

export default function App() {
  const [booting, setBooting] = useState(true)
  const [user, setUser] = useState<User | null>(null)
  const [shift, setShift] = useState<Shift | null>(null)
  const [adminOnly, setAdminOnly] = useState(false)

  const loadShift = () => api.currentShift().then(setShift).catch((e) => toast.error(e.message))

  useEffect(() => {
    api.me().then(async (u) => { setUser(u); if (u) await loadShift() }).finally(() => setBooting(false))
  }, [])

  const onLogin = async (u: User) => { setUser(u); await loadShift() }
  // the server refuses while the user still has an open shift; stay put and say why
  const logout = async () => {
    try { await api.logout() } catch (e) { toast.error((e as Error).message); return }
    setUser(null); setShift(null); setAdminOnly(false)
  }

  // a shift is only "yours" if you opened or took it over; anyone else must count the till first
  const mine = !!user && shift?.userId === user.id
  let screen
  if (booting) screen = <Spinner />
  else if (!user) screen = <Login onLogin={onLogin} />
  else if (user.mustChangePin) screen = <ChangePin user={user} onDone={setUser} onCancel={logout} />
  else if (adminOnly && user.role === 'admin') screen = <AdminPage user={user} onClose={() => { setAdminOnly(false); loadShift() }} />
  else if (!mine) screen = <OpenShift user={user} current={shift} onOpened={setShift} onRefresh={loadShift} onLogout={logout}
    onAdmin={user.role === 'admin' ? () => setAdminOnly(true) : undefined} />
  else screen = <Cashier user={user} shift={shift!} onLogout={logout} />

  return <>{screen}<Toasts /></>
}
