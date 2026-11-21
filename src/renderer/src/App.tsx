import { useEffect, useState } from 'react'
import type { Shift, User } from '@shared/types'
import { api } from './api'
import { Spinner, Toasts, toast } from './components/ui'
import Login from './screens/Login'
import ChangePin from './screens/ChangePin'
import OpenShift from './screens/OpenShift'
import Cashier from './screens/Cashier'

export default function App() {
  const [booting, setBooting] = useState(true)
  const [user, setUser] = useState<User | null>(null)
  const [shift, setShift] = useState<Shift | null>(null)

  const loadShift = () => api.currentShift().then(setShift).catch((e) => toast.error(e.message))

  useEffect(() => {
    api.me().then(async (u) => { setUser(u); if (u) await loadShift() }).finally(() => setBooting(false))
  }, [])

  const onLogin = async (u: User) => { setUser(u); await loadShift() }
  const logout = async () => { await api.logout().catch(() => {}); setUser(null); setShift(null) }

  let screen
  if (booting) screen = <Spinner />
  else if (!user) screen = <Login onLogin={onLogin} />
  else if (user.mustChangePin) screen = <ChangePin user={user} onDone={setUser} onCancel={logout} />
  else if (!shift) screen = <OpenShift user={user} onOpened={setShift} onLogout={logout} />
  else screen = <Cashier user={user} shift={shift} onShiftClosed={() => setShift(null)} onLogout={logout} />

  return <>{screen}<Toasts /></>
}
