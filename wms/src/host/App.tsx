import { useMemo, useState } from 'react'
import { SmartWarehouse, createMockAdapters, type User, type WmsConfig, type WmsEvent } from '../module'
import { createHttpData } from '../adapters/http/data'
import { createHttpImporter, createHttpRequests } from '../adapters/http/admin'
import { createHttpMaster } from '../adapters/http/master'
import { getToken, hostAuth } from './auth'
import Login from './Login'
import { getApiBaseUrl } from './serverConfig'

const base = {
  ...createMockAdapters(),
  data: createHttpData(),
  requests: createHttpRequests(),
  importer: createHttpImporter(),
  ...createHttpMaster(getApiBaseUrl(), () => getToken() ?? ''),
}

const config: WmsConfig = { routing: 'hash', warehouseName: 'Основной склад', pollIntervalMs: 2000 }
const onEvent = (e: WmsEvent) => console.log('[smart-warehouse]', e)

export default function HostApp() {
  const [user, setUser] = useState<User | null>(() => hostAuth.restore())
  const adapters = useMemo(
    () => (user ? { ...base, auth: { changePassword: async (o: string, n: string) => hostAuth.changePassword(user.login, o, n) } } : base),
    [user?.login], // eslint-disable-line react-hooks/exhaustive-deps
  )
  if (!user) return <Login onLogin={setUser} />
  return <SmartWarehouse user={user} adapters={adapters} config={config} onEvent={onEvent} onLogout={() => { hostAuth.logout(); setUser(null) }} />
}
