'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, ExternalLink, CheckSquare, RotateCcw } from 'lucide-react';
import { ItemMenu } from '@/components/ItemMenu';
import { api, TodoCheck, PRIORITY_LABEL } from '@/components/TodoBits';
import { compareProjects, compareTodos, projectStats, isOpen, dueInfo } from '@/lib/projects';

const REFRESH_MS = 60_000;
const MAX_TODOS = 3;

function WidgetProject({ name, pct, openCount, hot, todos, compact, busyIds, onToggle }) {
  const next = todos.filter(t => isOpen(t) || busyIds.has(t.id)).slice(0, MAX_TODOS);
  const rest = openCount - next.filter(isOpen).length;
  return (
    <section className="wg-proj" data-hot={hot > 0} data-clear={openCount === 0}>
      <div className="flex items-baseline gap-2">
        <span className="wg-name" title={name}>{name}</span>
        <span className="wg-open">{openCount} offen</span>
      </div>
      {pct !== null && (
        <div className="flex items-center gap-2 mt-2 mb-2">
          <div className="lx-bar flex-1" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${pct}%` }} />
          </div>
          <span className="wg-pct">{pct}%</span>
        </div>
      )}
      {!compact && next.map(t => {
        const due = dueInfo(t);
        const done = t.status === 'done';
        return (
          // Einzige vorhandene Aktion: abhaken. Kontextmenü ohne ⋯ (Widget bleibt kompakt)
          <ItemMenu key={t.id} asChild label={`Aktionen für „${t.title}“`} actions={[{
            key: 'toggle', label: done ? 'Wieder öffnen' : 'Erledigt', icon: done ? RotateCcw : CheckSquare,
            disabled: busyIds.has(t.id), onSelect: () => onToggle(t),
          }]}>
            <div className="wg-todo" data-todo-id={t.id}>
              <TodoCheck todo={t} onToggle={onToggle} disabled={busyIds.has(t.id)} />
              <span className="t" title={`${t.title} · ${PRIORITY_LABEL[t.priority] || t.priority}`}>{t.title}</span>
              {due && <span className="d" data-overdue={due.overdue}>{due.label}</span>}
            </div>
          </ItemMenu>
        );
      })}
      {!compact && rest > 0 && <div className="wg-more">+ {rest} weitere</div>}
    </section>
  );
}

export default function WidgetView({ compact }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [updated, setUpdated] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyIds, setBusyIds] = useState(() => new Set());
  const pending = useRef(0);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const d = await api('/api/projects/overview');
      if (pending.current === 0) setData({ projects: d.projects || [], unassigned: d.unassigned || [] });
      setUpdated(new Date());
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'Projekte · Widget';
    load();
    const timer = setInterval(load, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [load]);

  const toggle = async (todo) => {
    const status = todo.status === 'done' ? 'pending' : 'done';
    pending.current += 1;
    setBusyIds(prev => new Set(prev).add(todo.id));
    setData(prev => {
      if (!prev) return prev;
      const swap = (t) => (t.id === todo.id ? { ...t, status } : t);
      return {
        projects: prev.projects.map(p => {
          const todos = p.todos.map(swap);
          return { ...p, ...projectStats(p, todos), todos };
        }),
        unassigned: prev.unassigned.map(swap),
      };
    });
    try {
      await api(`/api/todos/${todo.id}`, 'PATCH', { status });
      await new Promise(r => setTimeout(r, 600));
    } catch (e) {
      setError(`Abhaken fehlgeschlagen: ${e.message}`);
    } finally {
      pending.current -= 1;
      setBusyIds(prev => { const n = new Set(prev); n.delete(todo.id); return n; });
      load();
    }
  };

  const active = (data?.projects || []).filter(p => p.status === 'active').sort(compareProjects);
  const loose = (data?.unassigned || []).filter(isOpen).sort(compareTodos);
  const openTotal = active.reduce((n, p) => n + p.open_count, 0) + loose.length;
  const time = updated ? updated.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '–';

  return (
    <div className="wg">
      <header className="wg-top">
        <div className="flex-1 min-w-0">
          <h1 className="wg-title">Projekte</h1>
          <div className="wg-sum mt-1"><b>{active.length}</b> aktiv · <b>{openTotal}</b> Todos offen</div>
        </div>
        <button type="button" className="pj-icon !w-9 !h-9" onClick={load} aria-label="Aktualisieren" title="Aktualisieren">
          <RefreshCw size={15} strokeWidth={1.6} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
        </button>
      </header>

      {error && <div className="text-[13px] text-[var(--down)]" role="alert">{error}</div>}

      {!data && !error ? (
        <p className="text-[13px] text-[var(--dim)] py-6">Projekte werden geladen …</p>
      ) : (
        <div className="wg-grid">
          {active.map(p => (
            <WidgetProject key={p.id} name={p.name} pct={p.progress_effective} openCount={p.open_count} hot={p.hot_count}
              todos={p.todos} compact={compact} busyIds={busyIds} onToggle={toggle} />
          ))}
          {!compact && loose.length > 0 && (
            <WidgetProject name="Ohne Projekt" pct={null} openCount={loose.length}
              hot={0} todos={data.unassigned.slice().sort(compareTodos).filter(t => isOpen(t) || busyIds.has(t.id))}
              compact={false} busyIds={busyIds} onToggle={toggle} />
          )}
          {data && active.length === 0 && loose.length === 0 && (
            <p className="text-[13px] text-[var(--dim)] py-6 text-center">Keine aktiven Projekte.</p>
          )}
        </div>
      )}

      <footer className="wg-foot">
        <span>Stand <span className="lx-num">{time}</span> · alle 60 s</span>
        <a href="/projects" target="_blank" rel="noreferrer" className="lx-link text-[12px]">
          <span>Im Dashboard öffnen</span>
          <ExternalLink size={11} strokeWidth={1.6} aria-hidden="true" />
        </a>
      </footer>
    </div>
  );
}
