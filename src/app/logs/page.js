'use client';
import { useCallback, useEffect, useState } from 'react';
import { Trash2, FileText } from 'lucide-react';
import { LoadingState, EmptyState, ErrorState } from '@/components/States';
import { SearchBar } from '@/components/SearchBar';
import { SystemSubnav } from '@/components/SystemSubnav';
import { PhIcon } from '@/components/PhosphorIcons';
import { useSiteConfig } from '@/components/SiteConfigProvider';

const DEFAULT_LOG_SOURCES = [
  { key: 'manual', label: 'Manuell', tag: '' },
  { key: 'agent', label: 'Agent', tag: 'acc' },
  { key: 'system', label: 'System', tag: 'acc2' },
];

// SQLite speichert tags als JSON-String; defensiv parsen (verhindert Client-Crash)
function parseTags(raw) {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {
      return raw.split(',').map(s => s.trim()).filter(Boolean);
    }
  }
  return [];
}

export default function LogsPage() {
  const site = useSiteConfig();
  const logSources = site.ops?.logSources?.length ? site.ops.logSources : DEFAULT_LOG_SOURCES;
  const sourceTag = Object.fromEntries(logSources.map(s => [s.key, s.tag || '']));
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: '', content: '', source: 'manual', tags: '' });
  const [expandedId, setExpandedId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);

  const loadLogs = useCallback(async (qVal = query, fVal = filter) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (qVal.trim()) params.set('q', qVal.trim());
      if (fVal !== 'all') params.set('source', fVal);
      const url = `/api/session-logs${params.toString() ? '?' + params.toString() : ''}`;
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const list = Array.isArray(data) ? data : [];
      // Client-Filter nach Quelle ergänzen, falls Backend source nicht filtert
      const filtered = fVal === 'all' ? list : list.filter(l => l.source === fVal);
      setLogs(filtered);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [query, filter]);

  useEffect(() => { loadLogs(query, filter); }, [query, filter, loadLogs]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const tags = form.tags.split(',').map(t => t.trim()).filter(Boolean);
      const res = await fetch('/api/session-logs/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, tags }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setForm({ title: '', content: '', source: 'manual', tags: '' });
      setShowForm(false);
      loadLogs(query, filter);
    } catch (e) {
      setError(e.message);
    }
  };

  const deleteLog = async (id) => {
    try {
      const res = await fetch(`/api/session-logs/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setConfirmId(null);
      loadLogs(query, filter);
    } catch (e) {
      setError(e.message);
    }
  };

  const filters = [
    { key: 'all', label: 'Alle' },
    ...logSources.map(s => ({ key: s.key, label: s.label })),
  ];

  return (
    <div>
      <SystemSubnav />

      <header className="lx-head">
        <div>
          <h1>Session-Logs</h1>
          <span className="lx-sub">Notizen, Entscheidungen und automatische Protokolle</span>
        </div>
        <button type="button" data-track="logs-new" onClick={() => setShowForm(!showForm)} className="lx-btn primary">
          <PhIcon name="plus" size={16} />
          <span>Neuer Log</span>
        </button>
      </header>

      <div className="mb-4">
        <SearchBar value={query} onChange={setQuery} placeholder="Logs durchsuchen …" onSearch={v => loadLogs(v, filter)} />
      </div>

      <div className="flex gap-2 mb-6 overflow-x-auto" role="group" aria-label="Quelle filtern">
        {filters.map(f => (
          <button
            key={f.key}
            type="button"
            data-track="logs-filter-source"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={`lx-chip ${filter === f.key ? 'on' : ''}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="lx-panel acc mb-6">
          <div className="flex items-center justify-between mb-4">
            <h3>Neuer Eintrag</h3>
            <button type="button" onClick={() => setShowForm(false)} className="pj-icon -mr-2" aria-label="Formular schließen">
              <PhIcon name="x" size={18} />
            </button>
          </div>
          <div className="space-y-3">
            <label className="block">
              <span className="lx-label mb-1">Titel</span>
              <input required placeholder="Kurzbeschreibung …" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}
                className="lx-input" autoFocus />
            </label>
            <label className="block">
              <span className="lx-label mb-1">Inhalt</span>
              <textarea rows={3} placeholder="Details …" value={form.content} onChange={e => setForm({ ...form, content: e.target.value })}
                className="lx-input" />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px] gap-3">
              <label className="block">
                <span className="lx-label mb-1">Tags (kommagetrennt)</span>
                <input placeholder="homelab, cron, …" value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })}
                  className="lx-input" />
              </label>
              <label className="block">
                <span className="lx-label mb-1">Quelle</span>
                <select value={form.source} onChange={e => setForm({ ...form, source: e.target.value })} className="lx-input">
                  {logSources.map(s => (
                    <option key={s.key} value={s.key}>{s.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex gap-2 pt-2">
              <button type="submit" className="lx-btn primary">Speichern</button>
              <button type="button" className="lx-btn ghost" onClick={() => setShowForm(false)}>Abbrechen</button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingState label="Logs werden geladen …" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => loadLogs(query, filter)} />
      ) : logs.length === 0 ? (
        <EmptyState
          title={query ? 'Keine Ergebnisse' : 'Keine Logs vorhanden'}
          description={query ? `Nichts für „${query}“ gefunden.` : 'Neue Einträge erscheinen hier automatisch oder über „Neuer Log“.'}
          actionLabel={!query ? 'Neuen Log anlegen' : null}
          onAction={!query ? () => setShowForm(true) : null}
        />
      ) : (
        <ul className="lx-list">
          {logs.map(log => {
            const tags = parseTags(log.tags);
            const open = expandedId === log.id;
            const confirming = confirmId === log.id;
            return (
              <li key={log.id} className="py-4">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(open ? null : log.id)}
                    aria-expanded={open}
                    className="flex items-start gap-3 min-w-0 flex-1 text-left bg-transparent border-0 p-0 cursor-pointer"
                  >
                    <FileText size={16} strokeWidth={1.6} className="text-[var(--acc)] mt-1 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[16px] font-semibold text-[var(--txt)] break-words">{log.title}</span>
                        <span className={`lx-tag ${sourceTag[log.source] || ''}`}>{log.source || 'manual'}</span>
                      </div>
                      {log.content && (
                        <p className={`text-[14px] text-[var(--txt2)] mt-1 whitespace-pre-wrap break-words ${open ? '' : 'line-clamp-2'}`}>
                          {log.content}
                        </p>
                      )}
                      <div className="flex items-center gap-2 mt-2 flex-wrap">
                        <span className="lx-num text-[12px] text-[var(--dim)]">
                          {new Date(log.created_at).toLocaleString('de-DE')}
                        </span>
                        {tags.map((tag, i) => (
                          <span key={i} className="lx-tag">{tag}</span>
                        ))}
                      </div>
                    </div>
                  </button>

                  {confirming ? (
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <button type="button" onClick={() => deleteLog(log.id)} className="lx-btn danger">Ja, löschen</button>
                      <button type="button" onClick={() => setConfirmId(null)} className="lx-btn ghost">Abbrechen</button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(log.id)}
                      className="pj-icon shrink-0"
                      aria-label={`Log „${log.title}“ löschen`}
                      title="Löschen"
                    >
                      <Trash2 size={16} strokeWidth={1.6} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
