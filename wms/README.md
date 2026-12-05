# 1С Smart Warehouse — встраиваемый модуль WMS

React-модуль, который **работает сам** (на встроенных mock-адаптерах) и **подключает внешние модули через порты**: данные склада, авторизацию, сканер, импорт, запросы. Внутренний код при подключении не меняется — хост передаёт свои реализации.

```
┌─────────────────────── ХОСТ (ваше приложение) ───────────────────────┐
│  сессия / вход        адаптеры (порты)             события наружу    │
│  user ───────────┐    data, requests, importer,  ┌── onEvent(e)      │
│                  ▼    scanner, auth, storage     │                   │
│        ┌─────────────────────────────────────────┴──┐                │
│        │  <SmartWarehouse user adapters config … /> │  ← модуль      │
│        │  UI по роли · сторы · роутер · стили        │                │
│        └─────────────────────────────────────────────┘                │
└──────────────────────────────────────────────────────────────────────┘
```

## Быстрый старт (встраивание)

```tsx
import { SmartWarehouse, createMockAdapters } from 'smart-warehouse-module'
import 'smart-warehouse-module/style.css'

<div style={{ height: '100vh' }}>            {/* у контейнера должна быть высота */}
  <SmartWarehouse
    user={{ login: 'operator', name: 'Оператор', role: 'operator' }}   // сессией владеет хост
    adapters={createMockAdapters()}                                     // или ваши реализации портов
    config={{ warehouseName: 'Основной склад', routing: 'memory' }}
    onEvent={(e) => console.log(e)}
    onLogout={() => signOut()}
  />
</div>
```
Интерфейс выбирается по `user.role`: `operator`, `admin` — десктопный; `keeper` — мобильный (рамка 390×844 на десктопе, на телефоне во весь экран).

## Props

| Prop | Тип | Описание |
|---|---|---|
| `user` | `{ login, name, role }` | Текущий пользователь. Модуль **не** рисует вход |
| `adapters` | `WmsAdapters` | Порты (таблица ниже). Обязателен только `data` |
| `config` | `WmsConfig` | Настройки (ниже) |
| `onEvent` | `(e: WmsEvent) => void` | События модуля наружу |
| `onLogout` | `() => void` | Пункт «Выйти» в меню профиля |
| `className`, `style` | | Для контейнера модуля |

**Config:** `warehouseName`, `theme` (`light`/`dark` по умолчанию), `routing` (`memory` — не трогает URL хоста, по умолчанию; `hash` — маршруты в `#`), `pollIntervalMs` (по умолчанию 2000, `0` — выкл.), `features.map3d` (`false` скрывает 3D).

## Порты (адаптеры)

| Порт | Обязателен | Что делает | Если не передан |
|---|---|---|---|
| `data` | да | остатки, задания, журнал, скан, подтверждение (`snapshot`, `createTask`, `startTask`, `scan`, `confirmTask`; опц. `subscribe`, `resetDemo`) | — |
| `requests` | нет | запросы пользователей для админа (`list`, `send`, `decide`) | раздел скрыт |
| `importer` | нет | приём **уже проверенных** строк CSV (`importData`) | раздел «Загрузка данных» скрыт |
| `scanner` | нет | `scan(): Promise<string>` — ТСД / камера | экран скана работает в режиме эмуляции |
| `auth` | нет | `changePassword?` | блок смены пароля скрыт |
| `storage` | нет | хранение настроек (тема) | `localStorage` с префиксом `wms:` |

Контракты — в `src/module/ports.ts` и `src/api/types.ts`. **При замене mock на реальный бэкенд бизнес-правила (остаток ≥ 0, идемпотентность подтверждения, атомарное перемещение, проверка скана) должны выполняться на стороне порта `data`** — в mock они реализованы в `src/adapters/mock/data.ts` и служат эталоном. `snapshot().version` обязан меняться при любом изменении данных.

### Пример: порт данных поверх FastAPI
```ts
import type { DataPort } from 'smart-warehouse-module'

export const createHttpData = (base: string, token: () => string): DataPort => {
  const call = async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const r = await fetch(base + path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` } })
    if (!r.ok) throw new Error(String(r.status))
    return r.json()
  }
  const post = (p: string, body?: unknown) => call<any>(p, { method: 'POST', body: JSON.stringify(body ?? {}) })
  return {
    snapshot: () => call('/snapshot'),
    createTask: (input, operator) => post('/tasks', { ...input, operator }),
    startTask: (id) => post(`/tasks/${id}/start`),
    scan: (code, expectedProductId) => post('/scan', { code, expectedProductId }),
    confirmTask: (id, p) => post(`/tasks/${id}/confirm`, p),
    subscribe: (onChange) => { const ws = new WebSocket(base.replace('http', 'ws') + '/ws'); ws.onmessage = onChange; return () => ws.close() },
  }
}
```
Ответы команд имеют форму `{ ok: true, data, duplicate? } | { ok: false, error }`.

### Пример: сканер
```ts
const scanner: ScannerPort = { scan: () => myTerminal.readBarcode() }   // вернуть строку штрихкода
```

## События (`onEvent`)
`task.created` · `task.confirmed` · `task.rejected` · `scan` · `import.completed` · `request.decided` — типы в `WmsEvent`.

## Изоляция и стили
- Стили и тема — только под `.wms-root` (глобальный preflight Tailwind отключён), стили хоста не затрагиваются.
- Сторы создаются на экземпляр: можно монтировать несколько модулей, глобальных синглтонов нет.
- Модуль сам не читает `localStorage`: только через порт `storage`.
- Шрифт Inter библиотека не подключает: хост задаёт его сам (в демо — `@fontsource/inter`), иначе подставится системный.

## Структура
```
src/module/      публичное ядро: SmartWarehouse, ports, stores, hooks, styles, index (экспорты)
src/adapters/    mock-реализации портов (data, requests, importer)
src/api/         доменные типы и селекторы
src/components/, layouts/, pages/, lib/   UI модуля (desktop, mobile, админ)
src/host/        ДЕМО-ХОСТ: вход, сессия, подключение модуля (не часть библиотеки)
electron/        оболочка desktop-приложения для демо-хоста
```

## Запуск демо-хоста
Нужен Node.js 22 LTS.
```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"   # Electron с зеркала
npm install
npm run dev              # браузер, http://localhost:5173
npm run electron:dev     # desktop-приложение
```
Логины демо-хоста: `admin/admin`, `operator/operator`, `keeper/keeper`.

Если Electron не скачался (`Electron failed to install correctly`):
```powershell
Remove-Item -Recurse -Force node_modules\electron
npm install electron@32 --save-dev
node node_modules\electron\install.js
# если не помогло — распаковать кэш вручную:
$zip = Get-ChildItem "$env:LOCALAPPDATA\electron\Cache" -Recurse -Filter "electron-v32.3.3-win32-x64.zip" | Select-Object -First 1
Remove-Item -Recurse -Force node_modules\electron\dist -ErrorAction SilentlyContinue
Expand-Archive $zip.FullName node_modules\electron\dist -Force
Set-Content -NoNewline -Path node_modules\electron\path.txt -Value "electron.exe"
```
Сброс демо-данных: консоль браузера → `localStorage.removeItem('wms:state_v1'); location.reload()`.

## Сборка библиотеки
```
npm run build:lib
```
Результат в `dist-lib/`: `smart-warehouse.js` (ESM), `style.css`, `types/`. Peer-зависимости: `react`, `react-dom` (≥18). Подключить локально: `npm i ../путь/к/проекту` или `npm pack` → `npm i smart-warehouse-module-0.1.0.tgz`. В `package.json` стоит `"private": true` — уберите его перед публикацией в реестр.


## Автономное клиент-серверное приложение

Этот репозиторий также содержит готовый standalone host:

- **Windows Desktop:** Electron + React; установщик собирается через `npm run electron:build`.
- **Android:** Capacitor + тот же React UI; отдельный APK собирается через `./build-android.ps1`.
- **Центральный сервер:** FastAPI + PostgreSQL в Docker Compose; Windows-скрипты находятся в `../server`.

Оба приложения подключаются к одному серверу в автономной LAN. Адрес API задаётся на экране входа, например `http://192.168.50.10:8000`. Не используйте `localhost` на клиентских устройствах.

Практические инструкции:
- [Полный запуск сервера, Windows и Android](инструкция.md)
- [Документация центрального сервера](../server/README.md)
- [Архитектура LAN](../docs/architecture-lan.md)
- [Сборка Android APK](../docs/android-app.md)
- [Сборка клиентских приложений](../docs/client-apps.md)

Ветка разработки архитектуры: `feature/lan-client-server`. Необходимые изменения пока не слиты в `main`.
