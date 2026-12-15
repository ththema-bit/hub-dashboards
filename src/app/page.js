'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  RefreshCw, Search, MessageSquare, Code2, Play, Bot, Download, MapPin, Globe, Activity, BookMarked, Server, FolderOpen, Terminal, Target,
  CheckSquare, RotateCcw, Sparkles, Monitor, FileText,
} from 'lucide-react';
import { LoadingState, ErrorState } from '@/components/States';
import { useOps, CronHealth, KanbanTile, Gpu2Switch } from '@/components/OpsPanels';
import { PhIcon } from '@/components/PhosphorIcons';
import { AskButton } from '@/components/AskButton';
import { useAssistant } from '@/components/AssistantProvider';
import { ItemMenu, ItemMenuButton } from '@/components/ItemMenu';
import { api, TodoCheck, PRIORITY_LABEL, PRIORITY_BADGE } from '@/components/TodoBits';
import { useSiteConfig } from '@/components/SiteConfigProvider';
import { todayBerlin, addDays, groupEventsByDay, formatEventTime } from '@/lib/calendar';
import { dueInfo } from '@/lib/projects';
import { HORIZON_LABEL } from '@/lib/goals';

const QUICK_ICONS = {
  message: MessageSquare,
  code: Code2,
  play: Play,
  download: Download,
  bot: Bot,
  book: BookMarked,
  globe: Globe,
  server: Server,
  folder: FolderOpen,
  terminal: Terminal,
};

function greeting(h) {
  if (h < 5) return 'Gute Nacht';
  if (h < 11) return 'Guten Morgen';
  if (h < 17) return 'Hallo';
  if (h < 22) return 'Guten Abend';
  return 'Gute Nacht';
}

const ledOf = s => (s === 'online' ? 'up' : s === 'offline' ? 'down' : s === 'degraded' ? 'warn' : '');

export default function Home() {
  const router = useRouter();
  const { askAbout, assistantName } = useAssistant();
  const site = useSiteConfig();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState([]);
  const [todos, setTodos] = useState([]);
  const [goals, setGoals] = useState([]);
  const [busyTodo, setBusyTodo] = useState(() => new Set());
  const [cal, setCal] = useState(null);
  const [calError, setCalError] = useState(null);
  const [pubStatus, setPubStatus] = useState(null);
  const [pubError, setPubError] = useState(null);
  const [lab, setLab] = useState(null);
  const [labError, setLabError] = useState(null);
  const [reportsUnread, setReportsUnread] = useState(0);
  const [error, setError] = useState(null);
  const [now, setNow] = useState(null);
  const [q, setQ] = useState('');
  const [ops, reloadOps] = useOps();

  const quickLinks = site.home?.quickLinks || [];
  const serviceLabels = site.home?.serviceLabels || {};
  const ownerName = site.site?.ownerName || '';
  const publicDomainLabel = site.urls?.publicDomainLabel || 'Public';
  const gpuSectionTitle = site.home?.gpuSectionTitle || 'Server GPUs';
  const docsLabel = site.nav?.docsLabel || 'Docs';
  const docsMeta = site.nav?.docsMeta || 'Lab-Doku & Bibliothek';
  const gpuWarnTemp = site.lab?.thresholds?.gpuTempWarn ?? 80;

  const load = async () => {
    setError(null);
    try {
      const [o, t, s, c, l, lb, g, rp] = await Promise.all([
        fetch('/api/overview', { cache: 'no-store' }).then(r => r.json()),
        fetch('/api/todos?status=pending', { cache: 'no-store' }).then(r => r.json()),
        fetch('/api/server-status', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
        fetch('/api/calendar', { cache: 'no-store' })
          .then(async r => ({ ok: r.ok, d: await r.json() }))
          .catch(e => ({ ok: false, d: { error: e.message } })),
        fetch('/api/lyxbar', { cache: 'no-store' })
          .then(async r => ({ ok: r.ok, d: await r.json() }))
          .catch(e => ({ ok: false, d: { error: e.message } })),
        fetch('/api/lab', { cache: 'no-store' })
          .then(async r => ({ ok: r.ok, d: await r.json() }))
          .catch(e => ({ ok: false, d: { error: e.message } })),
        fetch('/api/goals?status=active', { cache: 'no-store' })
          .then(r => (r.ok ? r.json() : []))
          .catch(() => []),
        fetch('/api/reports', { cache: 'no-store' })
          .then(r => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);
      setData(o);
      setTodos(Array.isArray(t) ? t.slice(0, 6) : []);
      setGoals(Array.isArray(g) ? g.slice(0, 4) : []);
      setStatus(Array.isArray(s) ? s : []);
      setReportsUnread(Number(rp?.unread_count) > 0 ? Number(rp.unread_count) : 0);
      if (c.ok && !c.d.error) { setCal(c.d); setCalError(null); } else { setCalError(c.d?.error || 'nicht erreichbar'); }
      if (l.ok && !l.d.error) { setPubStatus(l.d); setPubError(null); } else { setPubError(l.d?.error || 'nicht erreichbar'); }
      if (lb.ok && !lb.d.error) { setLab(lb.d); setLabError(null); } else { setLabError(lb.d?.error || 'nicht erreichbar'); }
    } catch (e) { setError(e.message); }
  };

  useEffect(() => {
    load();
    setNow(new Date());
    const a = setInterval(() => setNow(new Date()), 30000);
    const b = setInterval(async () => {
      try {
        const s = await (await fetch('/api/server-status', { cache: 'no-store' })).json();
        if (Array.isArray(s)) setStatus(s);
      } catch {}
      try {
        const r = await fetch('/api/lab', { cache: 'no-store' });
        const d = await r.json();
        if (r.ok && !d.error) { setLab(d); setLabError(null); }
      } catch {}
    }, 30000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);

  const toggleTodo = async (todo) => {
    const nextStatus = todo.status === 'done' ? 'pending' : 'done';
    setBusyTodo(prev => new Set(prev).add(todo.id));
    setTodos(prev => prev.map(t => (t.id === todo.id ? { ...t, status: nextStatus } : t)));
    try {
      await api(`/api/todos/${todo.id}`, 'PATCH', { status: nextStatus });
      setTimeout(() => { load(); }, 500);
    } catch {
      load();
    } finally {
      setBusyTodo(prev => { const n = new Set(prev); n.delete(todo.id); return n; });
    }
  };

  if (error) return <ErrorState error={error} onRetry={load} />;
  if (!data) return <LoadingState title="Heute" label="Übersicht wird geladen …" />;

  const svc = status.filter(s => s.service_name !== 'gpu');
  const up = svc.filter(s => s.status === 'online').length;
  const down = svc.filter(s => s.status === 'offline');
  const gpu = status.find(s => s.service_name === 'gpu');
  let gpus = gpu?.details;
  if (typeof gpus === 'string') { try { gpus = JSON.parse(gpus); } catch { gpus = []; } }
  if (!Array.isArray(gpus)) gpus = [];

  const search = e => {
    e.preventDefault();
    router.push(q.trim() ? `/hub?q=${encodeURIComponent(q.trim())}` : '/hub');
  };

  // Heute & morgen Termine (max 6)
  const todayStr = todayBerlin(now || new Date());
  const tomorrowStr = addDays(todayStr, 1);
  const calMap = new Map((cal?.calendars || []).map(c => [c.id, c]));
  const calByDay = cal?.events ? groupEventsByDay(cal.events) : new Map();
  const todayEvents = calByDay.get(todayStr) || [];
  const upcomingCal = [
    ...todayEvents.map(ev => ({ ev, dayLabel: 'Heute' })),
    ...(calByDay.get(tomorrowStr) || []).map(ev => ({ ev, dayLabel: 'Morgen' })),
  ].slice(0, 6);

  const pubCount = pubStatus ? (pubStatus.count ?? pubStatus.entries?.length ?? 0) : null;
  const pubUp = pubStatus ? (pubStatus.up ?? 0) : null;
  const pubLed = pubStatus ? (pubUp === pubCount ? 'up' : pubUp === 0 ? 'down' : 'warn') : (pubError ? 'down' : '');

  const labSum = lab?.summary || null;
  const labLed = labSum
    ? (labSum.devicesUp === 0 ? 'down' : labSum.warningCount > 0 ? 'warn' : 'up')
    : (labError ? 'down' : '');
  const pcDev = (lab?.devices || []).find((d) => d.type === 'windows') || null;
  const pcOnline = pcDev?.status === 'up';
  const pcWarn =
    pcOnline &&
    ((pcDev.cpuTempC != null && pcDev.cpuTempC >= (site.pc?.thresholds?.cpuTempWarn ?? 85)) ||
      Boolean(pcDev.pcGpu?.tempWarn));

  const greetText = now ? greeting(now.getHours()) : 'Hallo';

  return (
    <div>
      {/* Kopf: Begrüßung, Datum/Status, Dienst-Suche */}
      <header className="lx-head">
        <div>
          <h1>{ownerName ? `${greetText}, ${ownerName}` : greetText}</h1>
          <span className="lx-sub flex flex-wrap items-center gap-x-2 gap-y-1">
            {now && (
              <span>
                {now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })} ·{' '}
                <span className="lx-num">{now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <span className={`lx-led ${down.length ? 'down' : svc.length ? 'up' : ''}`} aria-hidden="true" />
              <span className={down.length ? 'text-[var(--down)]' : svc.length ? 'text-[var(--up)]' : 'text-[var(--dim)]'}>
                {down.length
                  ? `${down.length} ${down.length > 1 ? 'Dienste' : 'Dienst'} aus`
                  : svc.length
                    ? 'Alle Dienste erreichbar'
                    : 'Host-Status ausstehend'}
              </span>
            </span>
          </span>
        </div>

        <form onSubmit={search} data-track="home-search" className="flex items-stretch gap-2 w-full md:w-[380px]">
          <div className="lx-search flex-1 min-w-0">
            <Search size={16} strokeWidth={1.6} className="text-[var(--dim)] shrink-0" aria-hidden="true" />
            <input
              type="search"
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Dienst suchen (Enter → Hub) …"
              aria-label="Dienst im Hub suchen"
              autoComplete="off"
            />
          </div>
          <button type="button" data-track="home-refresh" onClick={load} className="lx-btn icon" aria-label="Startseite aktualisieren" title="Aktualisieren">
            <RefreshCw size={16} strokeWidth={1.6} aria-hidden="true" />
          </button>
        </form>
      </header>

      {/* Schwerpunkt-Panel: Heute im Blick (Termine + offene Todos) */}
      <section className="lx-panel acc" aria-label="Heute im Blick">
        <span className="lx-label acc mb-4">Heute im Blick</span>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Spalte 1: Heute & morgen (Kalender) */}
          <div className="min-w-0">
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <h3>Heute &amp; morgen</h3>
                {cal?.stale && <span className="lx-tag warn">veraltet</span>}
              </div>
              <Link href="/calendar" data-track="home-calendar-link" className="lx-link">
                <span>Kalender</span>
                <PhIcon name="arrow-right" size={14} />
              </Link>
            </div>

            {calError && !cal ? (
              <p className="text-[14px] text-[var(--down)] py-2">Kalender nicht erreichbar ({calError})</p>
            ) : upcomingCal.length === 0 ? (
              <p className="text-[14px] text-[var(--dim)] py-2">Heute und morgen stehen keine Termine an.</p>
            ) : (
              <ul className="lx-list">
                {upcomingCal.map(({ ev, dayLabel }, idx) => {
                  const evCtx = {
                    type: 'event',
                    id: String(ev.uid || `${ev.start || ''}-${ev.title || 'event'}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64),
                    title: ev.title || '(ohne Titel)',
                    when: `${dayLabel}, ${formatEventTime(ev)}`,
                    location: ev.location || '',
                    description: ev.description || '',
                    project: calMap.get(ev.cal)?.name || ev.cal || '',
                  };
                  return (
                    <ItemMenu key={`${ev.uid || ev.title}-${dayLabel}-${idx}`} asChild label={`Aktionen für Termin „${ev.title || '(ohne Titel)'}“`}
                      actions={[{ key: 'ask', label: `${assistantName} fragen`, icon: Sparkles, onSelect: () => askAbout(evCtx) }]}>
                      <li className="py-2.5 flex items-center gap-3 min-h-[44px]">
                        <span
                          className="w-2 h-2 shrink-0"
                          style={{ background: calMap.get(ev.cal)?.color || 'var(--acc)' }}
                          aria-hidden="true"
                        />
                        <span className={`lx-tag shrink-0 ${dayLabel === 'Heute' ? 'acc' : ''}`}>{dayLabel}</span>
                        <div className="min-w-0 flex-1">
                          <span className="block text-[14px] text-[var(--txt)] truncate">{ev.title || '(ohne Titel)'}</span>
                          {ev.location && (
                            <span className="lx-meta inline-flex items-center gap-1 max-w-full truncate">
                              <MapPin size={11} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />
                              <span className="truncate">{ev.location}</span>
                            </span>
                          )}
                        </div>
                        <span className="lx-num text-[13px] text-[var(--txt2)] shrink-0">{formatEventTime(ev)}</span>
                        <AskButton compact context={evCtx} />
                      </li>
                    </ItemMenu>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Spalte 2: Offene Todos (direkt abhakbar) */}
          <div className="min-w-0">
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h3>Offene Todos</h3>
              <Link href="/projects" data-track="home-projects-link" className="lx-link">
                <span>Alle Projekte</span>
                <PhIcon name="arrow-right" size={14} />
              </Link>
            </div>

            {todos.length === 0 ? (
              <p className="text-[14px] text-[var(--dim)] py-2">
                Nichts offen. Neue Aufgaben kannst du unter Projekte anlegen.
              </p>
            ) : (
              <ul className="lx-list">
                {todos.map(t => {
                  const due = dueInfo(t);
                  const done = t.status === 'done';
                  const askCtx = {
                    type: 'todo',
                    id: t.id,
                    title: t.title,
                    description: t.description || '',
                    priority: PRIORITY_LABEL[t.priority] || t.priority,
                    status: t.status,
                    due: t.due_date || '',
                  };
                  const menuLabel = `Aktionen für „${t.title}“`;
                  const actions = [
                    {
                      key: 'toggle', label: done ? 'Wieder öffnen' : 'Erledigt', icon: done ? RotateCcw : CheckSquare,
                      disabled: busyTodo.has(t.id), onSelect: () => toggleTodo(t),
                    },
                    { key: 'open', label: 'In Projekten öffnen', icon: FolderOpen, onSelect: () => router.push('/projects') },
                    { key: 'ask', label: `${assistantName} fragen`, icon: Sparkles, onSelect: () => askAbout(askCtx) },
                  ];
                  return (
                    <ItemMenu key={t.id} actions={actions} label={menuLabel} asChild>
                      <li data-track="home-todo-toggle" className="flex items-center gap-1 py-1 min-h-[44px]">
                        <TodoCheck todo={t} onToggle={toggleTodo} disabled={busyTodo.has(t.id)} />
                        <Link href="/projects" className="min-w-0 flex-1 py-1">
                          <span className={`block text-[14px] truncate ${done ? 'line-through text-[var(--dim)]' : 'text-[var(--txt)]'}`}>
                            {t.title}
                          </span>
                        </Link>
                        {due && (
                          <span className={`lx-num text-[12px] shrink-0 mr-2 ${due.overdue ? 'text-[var(--down)]' : due.today ? 'text-[var(--warn)]' : 'text-[var(--dim)]'}`}>
                            {due.label}
                          </span>
                        )}
                        <span className={`lx-tag shrink-0 ${PRIORITY_BADGE[t.priority] || ''}`}>
                          {PRIORITY_LABEL[t.priority] || t.priority}
                        </span>
                        <AskButton compact className="ml-1" context={askCtx} />
                        <ItemMenuButton actions={actions} label={menuLabel} track="home-todo-menu" />
                      </li>
                    </ItemMenu>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Kompakte Reports-Zeile (nur wenn ungelesene Reports vorhanden) */}
      {reportsUnread > 0 && (
        <Link
          href="/reports"
          data-track="home-reports-link"
          className="lx-block mt-4 flex flex-wrap items-center justify-between gap-2 text-[14px] text-[var(--txt2)] hover:text-[var(--txt)]"
          data-st="acc"
        >
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
            <FileText size={15} strokeWidth={1.6} className="text-[var(--acc)] shrink-0" aria-hidden="true" />
            <span className="text-[var(--txt)] font-medium">
              Reports: <span className="lx-num">{reportsUnread}</span> neu
            </span>
            <span className="lx-tag acc">neu</span>
          </span>
          <span className="text-[var(--acc)] text-[13px] font-medium shrink-0">Öffnen →</span>
        </Link>
      )}

      {/* Kompakte Ziele-Zeile */}
      <section className="lx-sec" aria-label="Aktive Ziele">
        <div className="lx-sec-head !mb-3">
          <h2 className="lx-sec-title text-[18px]">
            <Target size={17} strokeWidth={1.6} className="text-[var(--acc)] self-center" aria-hidden="true" />
            <span>Ziele</span>
            <span className="lx-num text-[13px] text-[var(--dim)] font-normal">{goals.length} aktiv</span>
          </h2>
          <Link href="/goals" className="lx-link">
            <span>Alle Ziele</span>
            <PhIcon name="arrow-right" size={14} />
          </Link>
        </div>
        {goals.length === 0 ? (
          <Link href="/goals" className="lx-block flex items-center justify-between gap-2 text-[14px] text-[var(--dim)] hover:text-[var(--txt)]">
            <span>Noch keine aktiven Ziele angelegt.</span>
            <span className="text-[var(--acc)] text-[13px] font-medium shrink-0">Ziel anlegen →</span>
          </Link>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {goals.map(g => (
              <Link key={g.id} href="/goals" className="lx-block block" data-st="up">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="lx-tag acc">{HORIZON_LABEL[g.horizon] || g.horizon}</span>
                  <span className="lx-num text-[12px] text-[var(--txt2)]">{g.progress}%</span>
                </div>
                <div className="text-[15px] font-semibold text-[var(--txt)] truncate">{g.title}</div>
                {g.why && <div className="lx-meta text-[12px] truncate mt-0.5">{g.why}</div>}
                <div className="lx-bar mt-2.5" role="progressbar" aria-valuenow={g.progress} aria-valuemin={0} aria-valuemax={100}>
                  <i style={{ width: `${g.progress}%` }} />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Kennzahlen ohne Kästen */}
      <section className="lx-sec" aria-label="Kennzahlen">
        <div className="lx-stat-row">
          <Link href="/projects" className="lx-stat-item">
            <div className={`lx-stat-val ${data.todos?.urgent ? 'text-[var(--down)]' : ''}`}>
              {data.todos?.pending || 0}
            </div>
            <span className="lx-meta">
              Offene Todos · {data.todos?.urgent || 0} dringend
            </span>
          </Link>

          <Link href="/calendar" className="lx-stat-item">
            <div className="lx-stat-val">{todayEvents.length}</div>
            <span className="lx-meta">
              {todayEvents.length === 1 ? 'Termin heute' : 'Termine heute'}
            </span>
          </Link>

          <Link href="/projects" className="lx-stat-item">
            <div className="lx-stat-val">{data.projects?.active || 0}</div>
            <span className="lx-meta">Aktive Projekte · {data.projects?.total || 0} gesamt</span>
          </Link>

          <Link href="/reminders" className="lx-stat-item">
            <div className={`lx-stat-val ${data.reminders?.overdue ? 'text-[var(--down)]' : ''}`}>
              {data.reminders?.upcoming || 0}
            </div>
            <span className="lx-meta">
              Erinnerungen · {data.reminders?.overdue || 0} überfällig
            </span>
          </Link>

          <Link href="/hub#public" className="lx-stat-item">
            <div className="flex items-baseline gap-2">
              <span className={`lx-led ${pubLed}`} aria-hidden="true" />
              <span className={`lx-stat-val ${pubLed === 'up' ? 'text-[var(--up)]' : pubLed === 'down' ? 'text-[var(--down)]' : ''}`}>
                {pubStatus ? `${pubUp}/${pubCount}` : '–'}
              </span>
            </div>
            <span className="lx-meta">
              {pubStatus ? `${publicDomainLabel} up` : pubError ? `${publicDomainLabel} nicht erreichbar` : `${publicDomainLabel} lädt …`}
            </span>
          </Link>
        </div>
      </section>

      {/* 01 Schnellstart */}
      <section className="lx-sec">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">01</span>
            <span>Schnellstart</span>
          </h2>
          <Link href="/hub" className="lx-link">
            <span>Alle Dienste</span>
            <PhIcon name="arrow-right" size={14} />
          </Link>
        </div>
        {quickLinks.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {quickLinks.map(t => {
              const Icon = QUICK_ICONS[t.icon] || Globe;
              const inner = (
                <>
                  <div className="flex items-center justify-between mb-3">
                    <Icon size={20} strokeWidth={1.6} className="text-[var(--acc)]" aria-hidden="true" />
                    <PhIcon name="arrow-right" size={14} className="text-[var(--dim)]" />
                  </div>
                  <div className="text-[16px] font-semibold text-[var(--txt)] leading-snug">{t.name}</div>
                  <div className="lx-meta mt-0.5 truncate">{t.sub}</div>
                </>
              );
              return t.ext ? (
                <a key={t.name} href={t.href} target="_blank" rel="noopener noreferrer" data-track={t.track} className="lx-block block">
                  {inner}
                </a>
              ) : (
                <Link key={t.name} href={t.href} data-track={t.track} className="lx-block block">
                  {inner}
                </Link>
              );
            })}
          </div>
        )}

        {/* Kompakte Docs-Zeile */}
        <Link
          href="/docs"
          data-track="home-docs-link"
          className="lx-block mt-3 flex flex-wrap items-center justify-between gap-2 text-[14px] text-[var(--txt2)] hover:text-[var(--txt)]"
        >
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
            <BookMarked size={15} strokeWidth={1.6} className="text-[var(--acc)] shrink-0" aria-hidden="true" />
            <span className="text-[var(--txt)] font-medium">{docsLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[var(--dim)]">{docsMeta}</span>
          </span>
          <span className="text-[var(--acc)] text-[13px] font-medium shrink-0">Öffnen →</span>
        </Link>
      </section>

      {/* 02 Betrieb */}
      <section className="lx-sec">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">02</span>
            <span>Betrieb</span>
          </h2>
          <Link href="/server" data-track="home-server-link" className="lx-link">
            <span>Systemstatus</span>
            <PhIcon name="arrow-right" size={14} />
          </Link>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <CronHealth ops={ops} compact />
          <KanbanTile compact />
          <Gpu2Switch ops={ops} reload={reloadOps} />
        </div>
      </section>

      {/* 03 Systeme */}
      <section className="lx-sec">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">03</span>
            <span>Systeme</span>
            <span className="lx-num text-[13px] text-[var(--dim)] font-normal">{up}/{svc.length} online</span>
          </h2>
          <Link href="/lab" className="lx-link">
            <span>Lab-Dashboard</span>
            <PhIcon name="arrow-right" size={14} />
          </Link>
        </div>

        {/* Kompakte Lab-Zeile (Prometheus: Geräte, GPU max Temp, WAN Durchsatz) */}
        <Link
          href="/lab"
          data-track="home-lab-link"
          className="lx-block mb-3 flex flex-wrap items-center justify-between gap-2 text-[14px] text-[var(--txt2)] hover:text-[var(--txt)]"
          data-st={labLed === 'up' ? 'up' : labLed === 'warn' ? 'warn' : labLed === 'down' ? 'down' : undefined}
        >
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
            <Activity size={15} strokeWidth={1.6} className="text-[var(--dim)] shrink-0" aria-hidden="true" />
            <span className={`lx-led ${labLed}`} aria-hidden="true" />
            {labSum ? (
              <>
                <span className="text-[var(--txt)] font-medium">
                  Lab: <span className="lx-num">{labSum.devicesUp}/{labSum.devicesTotal} up</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className={labSum.gpuMaxTemp != null && labSum.gpuMaxTemp > gpuWarnTemp ? 'text-[var(--warn)]' : ''}>
                  GPU <span className="lx-num">{labSum.gpuMaxTemp != null ? `${labSum.gpuMaxTemp} °C max` : '–'}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  WAN{' '}
                  <span className="lx-num">
                    {labSum.hasWan && labSum.wanTotalMbps != null
                      ? `${labSum.wanTotalMbps.toFixed(1).replace('.', ',')} Mbit/s`
                      : '–'}
                  </span>
                </span>
                {labSum.warningCount > 0 && (
                  <span className="lx-tag warn">{labSum.warningCount} Schwelle{labSum.warningCount > 1 ? 'n' : ''}</span>
                )}
              </>
            ) : labError ? (
              <span className="text-[var(--dim)]">Lab: Prometheus nicht erreichbar</span>
            ) : (
              <span className="text-[var(--dim)]">Lab: lädt …</span>
            )}
          </span>
          <span className="text-[var(--acc)] text-[13px] font-medium shrink-0">Lab öffnen →</span>
        </Link>

        {/* Kompakte PC-Zeile (nur wenn PC online) */}
        {pcOnline && (
          <Link
            href="/pc"
            data-track="home-pc-link"
            className="lx-block mb-3 flex flex-wrap items-center justify-between gap-2 text-[14px] text-[var(--txt2)] hover:text-[var(--txt)]"
            data-st={pcWarn ? 'warn' : 'up'}
          >
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <Monitor size={15} strokeWidth={1.6} className="text-[var(--dim)] shrink-0" aria-hidden="true" />
              <span className={`lx-led ${pcWarn ? 'warn' : 'up'}`} aria-hidden="true" />
              <span className="text-[var(--txt)] font-medium">{pcDev.name || site.pc?.name || 'PC'}</span>
              <span className="text-[var(--up)]">online</span>
              {pcDev.cpuTempC != null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={pcDev.cpuTempC >= (site.pc?.thresholds?.cpuTempWarn ?? 85) ? 'text-[var(--warn)]' : ''}>
                    CPU <span className="lx-num">{Math.round(pcDev.cpuTempC)} °C</span>
                  </span>
                </>
              )}
              {pcDev.pcGpu?.tempC != null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={pcDev.pcGpu.tempWarn ? 'text-[var(--warn)]' : ''}>
                    GPU <span className="lx-num">{Math.round(pcDev.pcGpu.tempC)} °C</span>
                  </span>
                </>
              )}
              {pcDev.totalPowerW != null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="lx-num text-[var(--txt)]">{pcDev.totalPowerW} W</span>
                </>
              )}
            </span>
            <span className="text-[var(--acc)] text-[13px] font-medium shrink-0">PC öffnen →</span>
          </Link>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.3fr] gap-3">
          <div className="lx-block" data-st={gpus.length ? 'up' : undefined}>
            <div className="flex items-baseline justify-between mb-3">
              <h3>{gpuSectionTitle}</h3>
              <Link href="/server" className="lx-link">Details →</Link>
            </div>
            {gpus.length === 0 ? (
              <p className="text-[13px] text-[var(--dim)]">Keine GPU-Daten vom Host vorhanden.</p>
            ) : (
              <div className="space-y-4">
                {gpus.map((g, i) => {
                  const pct = g.memTotal ? Math.round((g.memUsed / g.memTotal) * 100) : 0;
                  return (
                    <div key={i}>
                      <div className="flex justify-between text-[13px] mb-1.5 gap-2">
                        <span className="text-[var(--txt)] truncate">{g.name}</span>
                        <span className="lx-num text-[var(--dim)] shrink-0">
                          {g.temp}°C · {g.util}% · {g.power ?? '–'} W
                        </span>
                      </div>
                      <div className={`lx-bar ${pct > 95 ? 'warn' : ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                        <i style={{ width: `${pct}%` }} />
                      </div>
                      <div className="lx-num text-[12px] text-[var(--dim)] mt-1">
                        {(g.memUsed / 1024).toFixed(1)} / {(g.memTotal / 1024).toFixed(0)} GB VRAM
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lx-block" data-st={down.length ? 'down' : svc.length ? 'up' : undefined}>
            <div className="flex items-baseline justify-between mb-3">
              <h3>Dienste</h3>
              <Link href="/hub" className="lx-link">Alle im Hub →</Link>
            </div>
            {svc.length === 0 ? (
              <p className="text-[13px] text-[var(--dim)]">Keine lokalen Server-Checks gespeichert.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
                {svc.map(s => (
                  <Link
                    key={s.service_name}
                    href="/server"
                    className="flex items-center gap-2 text-[14px] text-[var(--txt)] hover:text-[var(--acc)] py-1"
                    title={`${s.label || s.service_name}: ${s.status}`}
                  >
                    <span className={`lx-led ${ledOf(s.status)}`} aria-hidden="true" />
                    <span className="truncate">{serviceLabels[s.service_name] || s.label || s.service_name}</span>
                  </Link>
                ))}
              </div>
            )}

            {/* Kompakte öffentliche Statuszeile */}
            <Link
              href="/hub#public"
              data-track="home-lyxbar-link"
              className="mt-4 pt-3 border-t border-[var(--line)] flex items-center justify-between gap-2 text-[13px] text-[var(--txt2)] hover:text-[var(--acc)] transition-colors"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Globe size={14} strokeWidth={1.6} className="text-[var(--dim)] shrink-0" aria-hidden="true" />
                <span className={`lx-led ${pubLed}`} aria-hidden="true" />
                <span className="truncate">
                  {pubStatus
                    ? <>{publicDomainLabel}: <span className="lx-num text-[var(--txt)] font-medium">{pubUp}/{pubCount} up</span></>
                    : pubError
                      ? `${publicDomainLabel}: nicht erreichbar`
                      : `${publicDomainLabel}: lädt …`}
                </span>
                {pubStatus?.stale && <span className="lx-tag warn">veraltet</span>}
              </span>
              <span className="text-[var(--acc)] shrink-0">Öffnen →</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
