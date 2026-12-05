import React, { useEffect, useState } from "react";
import { getToken } from "../../host/auth";
import "./admin-pages.css";
import { getApiBaseUrl } from "../../host/serverConfig";

type Props = { token?: string; apiUrl?: string };
type DbConfig = { id: number; name: string; description?: string; is_active?: boolean };

export default function Db({ token, apiUrl = getApiBaseUrl() }: Props) {
  const authToken = token || getToken() || "";
  const [info, setInfo] = useState<any>(null);
  const [configs, setConfigs] = useState<DbConfig[]>([]);
  const [sql, setSql] = useState("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;");
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function api(path: string, init: RequestInit = {}) {
    const response = await fetch(`${apiUrl}${path}`, {
      ...init,
      headers: {
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || data.error || `HTTP ${response.status}`);
    if (data?.ok === false) throw new Error(data.error || "Запрос не выполнен");
    return data;
  }

  async function load() {
    setLoading(true); setError("");
    try {
      const [databaseInfo, databaseConfigs] = await Promise.all([
        api("/admin/database/info"),
        api("/admin/databases"),
      ]);
      setInfo(databaseInfo);
      setConfigs(Array.isArray(databaseConfigs) ? databaseConfigs : databaseConfigs.data || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить информацию о БД");
    } finally { setLoading(false); }
  }

  useEffect(() => { if (authToken) void load(); }, [authToken, apiUrl]);

  async function executeSql() {
    setLoading(true); setError(""); setResult(null);
    try {
      const data = await api("/admin/database/query", {
        method: "POST",
        body: JSON.stringify({ query: sql }),
      });
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка SQL-запроса");
    } finally { setLoading(false); }
  }

  async function saveConfig(config: DbConfig) {
    setLoading(true); setError("");
    try {
      await api(`/admin/databases/${config.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: config.name,
          description: config.description,
          isActive: config.is_active,
        }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить конфигурацию");
      setLoading(false);
    }
  }

  const rows = result?.data ?? result?.rows ?? [];

  return <main className="admin-page">
    <header className="admin-page__header">
      <div><span className="admin-page__eyebrow">WMS / ADMIN</span><h1>База данных</h1>
        <p>Состояние подключения, конфигурации и SQL-запросы только для чтения.</p></div>
      <button onClick={() => void load()} disabled={loading}>Обновить</button>
    </header>
    {error && <div className="admin-alert admin-alert--error">{error}</div>}
    {loading && <p className="admin-muted">Загрузка…</p>}

    <section className="admin-grid admin-grid--3">
      <article className="admin-card"><small>Подключение</small><strong>{info?.status || "—"}</strong></article>
      <article className="admin-card"><small>Тип базы</small><strong>{info?.engine || "—"}</strong></article>
      <article className="admin-card"><small>Количество таблиц</small><strong>{info?.tables?.length ?? "—"}</strong></article>
    </section>

    <section className="admin-card">
      <h2>Информация о подключении</h2>
      <p><b>База данных:</b> {info?.database || info?.database_url || "—"}</p>
      <p><b>Таблицы:</b> {(info?.tables || []).join(", ") || "—"}</p>
    </section>

    <section className="admin-card">
      <h2>Конфигурации</h2>
      <p className="admin-muted">Изменение записи конфигурации не переключает фактическое подключение. Адрес БД задаётся в DATABASE_URL и применяется после перезапуска backend.</p>
      {configs.map(config => <div className="admin-config" key={config.id}>
        <label>Название<input value={config.name} onChange={e => setConfigs(old => old.map(x => x.id === config.id ? {...x, name:e.target.value} : x))}/></label>
        <label>Описание<input value={config.description || ""} onChange={e => setConfigs(old => old.map(x => x.id === config.id ? {...x, description:e.target.value} : x))}/></label>
        <label className="admin-inline"><input type="checkbox" checked={!!config.is_active} onChange={e => setConfigs(old => old.map(x => x.id === config.id ? {...x, is_active:e.target.checked} : x))}/> Активна</label>
        <button onClick={() => void saveConfig(config)} disabled={loading}>Сохранить</button>
      </div>)}
      {!configs.length && <p className="admin-muted">Конфигурации не найдены.</p>}
    </section>

    <section className="admin-card">
      <h2>SQL-консоль</h2>
      <p className="admin-muted">Разрешены только SELECT-запросы к PostgreSQL. Изменяющие запросы блокируются backend.</p>
      <textarea className="admin-sql" value={sql} onChange={e => setSql(e.target.value)} spellCheck={false}/>
      <button className="admin-button--primary" onClick={() => void executeSql()} disabled={loading || !sql.trim()}>Выполнить</button>
      {result && <div className="admin-result">
        <h3>Результат запроса</h3>
        {rows.length ? <div className="admin-table-wrap"><table><thead><tr>{Object.keys(rows[0]).map(k => <th key={k}>{k}</th>)}</tr></thead>
          <tbody>{rows.map((row: any, i: number) => <tr key={i}>{Object.values(row).map((v: any, j) => <td key={j}>{String(v ?? "")}</td>)}</tr>)}</tbody></table></div>
          : <p className="admin-muted">Запрос выполнен. Данных для отображения нет.</p>}
      </div>}
    </section>
  </main>;
}
