import { useState, type FormEvent } from 'react'
import { Lock, Moon, Sun, User as UserIcon } from 'lucide-react'
import { Button, Card, Input, Logo } from '../components/ui'
import type { User } from '../module'
import { hostAuth } from './auth'
import { getApiBaseUrl, setApiBaseUrl } from './serverConfig'

/** Экран входа принадлежит хосту; тему читает из того же ключа, что и модуль (wms:theme) */
export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [l, setL] = useState('')
  const [p, setP] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [theme, setTheme] = useState(() => localStorage.getItem('wms:theme') || 'light')
  const [serverUrl, setServerUrl] = useState(() => getApiBaseUrl())

  const flip = () => {
    const t = theme === 'dark' ? 'light' : 'dark'
    localStorage.setItem('wms:theme', t)
    setTheme(t)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (loading) return
    setErr('')
    setLoading(true)
    try {
      setApiBaseUrl(serverUrl)
      const u = await hostAuth.login(l, p)
      onLogin(u)
    } catch (error: any) {
      setErr(error?.message || 'Неверный логин или пароль')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="wms-root" data-theme={theme} style={{ height: '100%' }}>
      <div className="relative grid min-h-full place-items-center p-4">
        <button
          type="button"
          onClick={flip}
          aria-label="Сменить тему"
          className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-xl border border-line bg-card hover:bg-accent"
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <Card className="w-full max-w-sm">
          <form onSubmit={submit} className="space-y-4">
            <div className="flex justify-center py-2"><Logo /></div>
            <h1 className="text-center text-xl font-extrabold">Вход в систему</h1>
            <Input
              label="Адрес сервера"
              value={serverUrl}
              onChange={(e) => { setServerUrl(e.target.value); setErr('') }}
              autoComplete="url"
            />
            <p className="text-xs text-muted">Например: http://192.168.50.10:8000</p>
            <Input
              label="Логин"
              icon={UserIcon}
              value={l}
              onChange={(e) => { setL(e.target.value); setErr('') }}
              autoFocus
              autoComplete="username"
            />
            <Input
              label="Пароль"
              icon={Lock}
              type="password"
              value={p}
              onChange={(e) => { setP(e.target.value); setErr('') }}
              error={err}
              autoComplete="current-password"
            />
            <Button type="submit" className="w-full" big disabled={loading}>
              {loading ? 'Вход...' : 'Войти'}
            </Button>
            <p className="text-center text-xs text-muted">
              admin / admin123 · operator / operator123 · storekeeper / storekeeper123
            </p>
          </form>
        </Card>
      </div>
    </div>
  )
}
