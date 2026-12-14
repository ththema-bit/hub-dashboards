'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronRight, ChevronDown, Pencil, Trash2, ExternalLink, Inbox, PanelTop, Target, RotateCcw, CheckSquare, Flag, CircleDot,
  CalendarDays, FolderInput, Sparkles, Plus, Copy, ChevronsUpDown,
} from 'lucide-react';
import { LoadingState, EmptyState, ErrorState } from '@/components/States';
import { SearchBar } from '@/components/SearchBar';
import { PhIcon } from '@/components/PhosphorIcons';
import { AskButton } from '@/components/AskButton';
import { useAssistant } from '@/components/AssistantProvider';
import { ItemMenu, ItemMenuButton, copyText, dueShortcuts } from '@/components/ItemMenu';
import {
  api, TodoCheck, PRIORITIES, PRIORITY_LABEL, PRIORITY_BADGE, TODO_STATUSES, TODO_STATUS_LABEL,
} from '@/components/TodoBits';
import { compareProjects, compareTodos, projectStats, isOpen, dueInfo } from '@/lib/projects';
import { HORIZON_LABEL } from '@/lib/goals';

const statusTag = { active: 'acc2', paused: 'warn', completed: 'acc', archived: '' };
const statusLabels = { active: 'Aktiv', paused: 'Pausiert', completed: 'Fertig', archived: 'Archiviert' };
const statusStrip = { active: 'up', paused: 'degraded', completed: 'acc' };
const categoryLabels = { general: 'Allgemein', career: 'Karriere', tech: 'Tech', gaming: 'Gaming' };
const UNASSIGNED = 'none';
const LS_OPEN = 'projects.open';
const LS_DONE = 'projects.showDone';

const emptyProject = { name: '', description: '', category: 'general', status: 'active', progress: 0, link: '', sort_order: 0 };
const emptyTodo = { title: '', description: '', priority: 'medium', due_date: '' };

/* ---------- Todo-Zeile ---------- */
function TodoEditor({ todo, busy, onSave, onCancel }) {
  const [title, setTitle] = useState(todo.title || '');
  const [description, setDescription] = useState(todo.description || '');
  const [saving, setSaving] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const t = title.trim();
    if (!t || saving) return;
    setSaving(true);
    const ok = await onSave({ title: t, description: description.trim() });
    setSaving(false);
    if (ok) onCancel();
  };
  return (
    <form onSubmit={submit} className="grid gap-3 mb-4" aria-label="Todo bearbeiten"
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } }}>
      <label>
        <span className="lx-label mb-1">Titel</span>
        <input className="lx-input" value={title} onChange={e => setTitle(e.target.value)} required autoFocus aria-label="Titel" />
      </label>
      <label>
        <span className="lx-label mb-1">Beschreibung</span>
        <textarea className="lx-input" rows={3} value={description} onChange={e => setDescription(e.target.value)} aria-label="Beschreibung" />
      </label>
      <div className="flex items-center gap-2 flex-wrap">
        <button type="submit" className="lx-btn primary" disabled={saving || busy || !title.trim()}>Speichern</button>
        <button type="button" className="lx-btn ghost" onClick={onCancel}>Abbrechen</button>
      </div>
    </form>
  );
}

function TodoRow({ todo, projects, busy, onToggle, onPatch, onDelete }) {
  const { askAbout, assistantName } = useAssistant();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState(false);
  const dateRef = useRef(null);
  const [dateSignal, setDateSignal] = useState(0);
  const due = dueInfo(todo);
  const done = todo.status === 'done';
  const projectName = projects.find(p => p.id === todo.project_id)?.name || 'Ohne Projekt';
  const askCtx = {
    type: 'todo',
    id: todo.id,
    title: todo.title,
    description: todo.description || '',
    project: projectName,
    priority: PRIORITY_LABEL[todo.priority] || todo.priority,
    status: TODO_STATUS_LABEL[todo.status] || todo.status,
    due: todo.due_date || '',
  };

  // "Fällig ▸ Datum wählen …": Detail aufklappen und Datumsfeld fokussieren
  useEffect(() => {
    if (!dateSignal || !open || !dateRef.current) return;
    const el = dateRef.current;
    el.focus();
    el.scrollIntoView({ block: 'nearest' });
    try { el.showPicker?.(); } catch { /* braucht je nach Browser eine Nutzergeste */ }
  }, [dateSignal, open]);

  const currentDue = (todo.due_date || '').slice(0, 10);
  const quick = dueShortcuts();
  const setDue = (value) => onPatch(todo, { due_date: value });
  const statusList = TODO_STATUSES.includes(todo.status) ? TODO_STATUSES : [...TODO_STATUSES, todo.status];

  const actions = [
    {
      key: 'toggle',
      label: done ? 'Wieder öffnen' : 'Erledigt',
      icon: done ? RotateCcw : CheckSquare,
      disabled: busy,
      onSelect: () => onToggle(todo),
    },
    {
      key: 'edit',
      label: 'Bearbeiten',
      icon: Pencil,
      keepFocus: true,
      onSelect: () => { setOpen(true); setConfirm(false); setEditing(true); },
    },
    {
      key: 'priority',
      label: 'Priorität',
      icon: Flag,
      separatorBefore: true,
      disabled: busy,
      items: PRIORITIES.map(p => ({
        key: `prio-${p}`, label: PRIORITY_LABEL[p], checked: todo.priority === p,
        onSelect: () => { if (todo.priority !== p) onPatch(todo, { priority: p }); },
      })),
    },
    {
      key: 'status',
      label: 'Status',
      icon: CircleDot,
      disabled: busy,
      items: statusList.map(st => ({
        key: `status-${st}`, label: TODO_STATUS_LABEL[st] || st, checked: todo.status === st,
        onSelect: () => { if (todo.status !== st) onPatch(todo, { status: st }); },
      })),
    },
    {
      key: 'due',
      label: 'Fällig',
      icon: CalendarDays,
      disabled: busy,
      items: [
        { key: 'due-today', label: 'Heute', checked: currentDue === quick.today, onSelect: () => setDue(quick.today) },
        { key: 'due-tomorrow', label: 'Morgen', checked: currentDue === quick.tomorrow, onSelect: () => setDue(quick.tomorrow) },
        { key: 'due-monday', label: 'Nächste Woche (Mo)', checked: currentDue === quick.nextMonday, onSelect: () => setDue(quick.nextMonday) },
        {
          key: 'due-pick', label: 'Datum wählen …', keepFocus: true,
          onSelect: () => { setOpen(true); setDateSignal(n => n + 1); },
        },
        { key: 'due-clear', label: 'Entfernen', disabled: !currentDue, onSelect: () => setDue(null) },
      ],
    },
    {
      key: 'move',
      label: 'Verschieben nach',
      icon: FolderInput,
      disabled: busy,
      items: [
        ...projects.map(p => ({
          key: `move-${p.id}`, label: p.name, checked: todo.project_id === p.id,
          onSelect: () => { if (todo.project_id !== p.id) onPatch(todo, { project_id: p.id }); },
        })),
        {
          key: 'move-none', label: 'Ohne Projekt', checked: todo.project_id == null || !projects.some(p => p.id === todo.project_id),
          onSelect: () => { if (todo.project_id != null) onPatch(todo, { project_id: null }); },
        },
      ],
    },
    { key: 'ask', label: `${assistantName} fragen`, icon: Sparkles, separatorBefore: true, onSelect: () => askAbout(askCtx) },
    {
      key: 'delete', label: 'Löschen', icon: Trash2, danger: true, confirmLabel: 'Wirklich löschen?', separatorBefore: true,
      disabled: busy, onSelect: () => onDelete(todo),
    },
  ];
  const menuLabel = `Aktionen für „${todo.title}“`;

  return (
    <li className="pj-todo" data-prio={todo.priority} data-done={done} data-todo-id={todo.id}>
      <ItemMenu actions={actions} label={menuLabel} asChild>
        <div className="pj-row" data-track="projects-todo-toggle">
          <TodoCheck todo={todo} onToggle={onToggle} disabled={busy} />
          <button type="button" className="pj-main" aria-expanded={open} onClick={() => { setOpen(!open); setConfirm(false); }}>
            <div className="pj-title">{todo.title}</div>
            <div className="flex gap-1.5 mt-1.5 flex-wrap items-center">
              <span className={`lx-tag ${PRIORITY_BADGE[todo.priority] || ''}`}>{PRIORITY_LABEL[todo.priority] || todo.priority}</span>
              {todo.status !== 'pending' && (
                <span className={`lx-tag ${done ? 'acc2' : 'acc'}`}>{TODO_STATUS_LABEL[todo.status] || todo.status}</span>
              )}
              {due && (
                <span className={`lx-tag ${due.overdue ? 'down' : due.today ? 'warn' : ''}`}>
                  {due.overdue ? 'überfällig ' : due.today ? 'heute ' : 'fällig '}{due.label}
                </span>
              )}
            </div>
          </button>
          <AskButton compact context={askCtx} />
          <ItemMenuButton actions={actions} label={menuLabel} track="projects-todo-menu" />
        </div>
      </ItemMenu>

      {open && (
        <div className="pj-detail">
          {editing ? (
            <TodoEditor todo={todo} busy={busy} onSave={(patch) => onPatch(todo, patch)} onCancel={() => setEditing(false)} />
          ) : (
            <p className={`text-[14px] whitespace-pre-wrap mb-4 ${todo.description ? 'text-[var(--txt2)]' : 'text-[var(--dim)]'}`}>
              {todo.description || 'Keine Beschreibung hinterlegt.'}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <label>
              <span className="lx-label mb-1">Status</span>
              <select className="lx-input" value={todo.status} disabled={busy} aria-label="Status"
                onChange={e => onPatch(todo, { status: e.target.value })}>
                {TODO_STATUSES.map(s => <option key={s} value={s}>{TODO_STATUS_LABEL[s]}</option>)}
                {!TODO_STATUSES.includes(todo.status) && <option value={todo.status}>{TODO_STATUS_LABEL[todo.status] || todo.status}</option>}
              </select>
            </label>
            <label>
              <span className="lx-label mb-1">Priorität</span>
              <select className="lx-input" value={todo.priority} disabled={busy} aria-label="Priorität"
                onChange={e => onPatch(todo, { priority: e.target.value })}>
                {PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
            </label>
            <label>
              <span className="lx-label mb-1">Fällig</span>
              <input ref={dateRef} type="date" className="lx-input" value={currentDue} disabled={busy} aria-label="Fällig"
                onChange={e => onPatch(todo, { due_date: e.target.value || null })} />
            </label>
            <label>
              <span className="lx-label mb-1">Projekt</span>
              <select className="lx-input" value={todo.project_id ?? ''} disabled={busy} aria-label="Projekt"
                onChange={e => onPatch(todo, { project_id: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Ohne Projekt</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          </div>
          <div className="flex items-center gap-2 mt-4 flex-wrap">
            {!editing && (
              <button type="button" className="lx-btn" onClick={() => { setEditing(true); setConfirm(false); }}>
                <Pencil size={14} strokeWidth={1.6} aria-hidden="true" />
                <span>Bearbeiten</span>
              </button>
            )}
            {confirm ? (
              <>
                <span className="text-[13px] text-[var(--down)]">Todo wirklich löschen?</span>
                <button type="button" className="lx-btn danger" disabled={busy} onClick={() => onDelete(todo)}>Ja, löschen</button>
                <button type="button" className="lx-btn ghost" onClick={() => setConfirm(false)}>Abbrechen</button>
              </>
            ) : (
              <button type="button" className="lx-btn danger" onClick={() => setConfirm(true)}>
                <Trash2 size={14} strokeWidth={1.6} aria-hidden="true" />
                <span>Löschen</span>
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/* ---------- Neues Todo (pro Projekt) ---------- */
function AddTodo({ projectId, onCreate, focusSignal = 0 }) {
  const [form, setForm] = useState(emptyTodo);
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);

  // Kontextmenü "Todo hinzufügen": Feld fokussieren, sobald das Projekt aufgeklappt ist
  useEffect(() => {
    if (!focusSignal || !inputRef.current) return;
    inputRef.current.focus();
    inputRef.current.scrollIntoView({ block: 'center' });
  }, [focusSignal]);

  const submit = async (e) => {
    e.preventDefault();
    const title = form.title.trim();
    if (!title || saving) return;
    setSaving(true);
    const ok = await onCreate({
      title,
      description: form.description.trim(),
      priority: form.priority,
      due_date: form.due_date || null,
      project_id: projectId,
    });
    setSaving(false);
    if (ok) {
      setForm({ ...emptyTodo, priority: form.priority });
      inputRef.current?.focus();
    }
  };

  return (
    <form onSubmit={submit} className="pj-add border-t border-[var(--line)] p-4">
      <div className="flex gap-2 items-stretch">
        <input
          ref={inputRef}
          className="lx-input flex-1 min-w-0"
          placeholder="Neues Todo hinzufügen …"
          aria-label="Neues Todo"
          value={form.title}
          onChange={e => setForm({ ...form, title: e.target.value })}
        />
        <button type="submit" data-track="projects-todo-add" className="lx-btn icon shrink-0" disabled={!form.title.trim() || saving} aria-label="Todo anlegen">
          <PhIcon name="plus" size={18} />
        </button>
      </div>
      {more ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
          <textarea
            className="lx-input sm:col-span-2"
            rows={2}
            placeholder="Beschreibung (optional)"
            aria-label="Beschreibung"
            value={form.description}
            onChange={e => setForm({ ...form, description: e.target.value })}
          />
          <select className="lx-input" value={form.priority} aria-label="Priorität" onChange={e => setForm({ ...form, priority: e.target.value })}>
            {PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </select>
          <input type="date" className="lx-input" value={form.due_date} aria-label="Fällig" onChange={e => setForm({ ...form, due_date: e.target.value })} />
        </div>
      ) : (
        <button type="button" className="lx-link mt-2 py-1" onClick={() => setMore(true)}>
          + Beschreibung, Priorität, Fälligkeit
        </button>
      )}
    </form>
  );
}

/* ---------- Projekt anlegen / bearbeiten ---------- */
function ProjectForm({ project, categories, goals = [], hasTodos, onSave, onDelete, onCancel }) {
  const isNew = !project;
  const [form, setForm] = useState(() => ({
    ...emptyProject,
    goal_ids: (project?.linked_goals || []).map(g => g.id),
    ...(project ? {
      name: project.name || '', description: project.description || '', category: project.category || 'general',
      status: project.status || 'active', progress: project.progress || 0, link: project.link || '', sort_order: project.sort_order || 0,
    } : {}),
  }));
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const toggleGoal = (gid) => {
    setForm(prev => ({
      ...prev,
      goal_ids: prev.goal_ids.includes(gid)
        ? prev.goal_ids.filter(id => id !== gid)
        : [...prev.goal_ids, gid],
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || saving) return;
    setSaving(true);
    await onSave({
      name: form.name.trim(),
      description: form.description.trim(),
      category: form.category.trim() || 'general',
      status: form.status,
      progress: Math.max(0, Math.min(100, parseInt(form.progress, 10) || 0)),
      link: form.link.trim(),
      sort_order: parseInt(form.sort_order, 10) || 0,
      goal_ids: form.goal_ids,
    });
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className={isNew ? 'lx-panel acc mb-6' : 'p-4'}>
      <div className="flex items-center justify-between mb-4">
        <h3>{isNew ? 'Neues Projekt' : 'Projekt bearbeiten'}</h3>
        <button type="button" onClick={onCancel} className="pj-icon -mr-2" aria-label="Schließen">
          <PhIcon name="x" size={18} />
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <label className="col-span-2 md:col-span-4">
          <span className="lx-label mb-1">Name</span>
          <input required className="lx-input" value={form.name} onChange={set('name')} autoFocus aria-label="Name" />
        </label>
        <label className="col-span-2 md:col-span-4">
          <span className="lx-label mb-1">Beschreibung</span>
          <textarea className="lx-input" rows={2} value={form.description} onChange={set('description')} aria-label="Beschreibung" />
        </label>
        <label>
          <span className="lx-label mb-1">Kategorie</span>
          <input className="lx-input" list="pj-categories" value={form.category} onChange={set('category')} aria-label="Kategorie" />
          <datalist id="pj-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
        </label>
        <label>
          <span className="lx-label mb-1">Status</span>
          <select className="lx-input" value={form.status} onChange={set('status')} aria-label="Status">
            {Object.keys(statusLabels).map(s => <option key={s} value={s}>{statusLabels[s]}</option>)}
          </select>
        </label>
        <label>
          <span className="lx-label mb-1">Fortschritt %</span>
          <input type="number" min="0" max="100" className="lx-input lx-num" value={form.progress} onChange={set('progress')} aria-label="Fortschritt" />
        </label>
        <label>
          <span className="lx-label mb-1">Reihenfolge</span>
          <input type="number" className="lx-input lx-num" value={form.sort_order} onChange={set('sort_order')} aria-label="Reihenfolge" />
        </label>
        <label className="col-span-2 md:col-span-4">
          <span className="lx-label mb-1">Link / Ordner</span>
          <input className="lx-input" placeholder="https://… oder /pfad/zum/projekt" value={form.link} onChange={set('link')} aria-label="Link" />
        </label>
        {goals.length > 0 && (
          <div className="col-span-2 md:col-span-4">
            <span className="lx-label mb-2">Zugeordnete Ziele</span>
            <div className="flex flex-wrap gap-2">
              {goals.map(g => {
                const selected = form.goal_ids.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleGoal(g.id)}
                    className={`lx-chip ${selected ? 'on' : ''}`}
                  >
                    <Target size={13} strokeWidth={1.6} aria-hidden="true" />
                    <span>{g.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <p className="lx-meta mt-3">
        {hasTodos
          ? 'Dieses Projekt hat Todos: der angezeigte Fortschritt kommt aus erledigt/gesamt; der Wert hier ist nur der Rückfall.'
          : 'Der Fortschritt-Wert gilt, solange das Projekt keine Todos hat. Danach zählt erledigt/gesamt.'}
      </p>
      <div className="flex items-center gap-2 mt-4 flex-wrap">
        <button type="submit" className="lx-btn primary" disabled={saving || !form.name.trim()}>Speichern</button>
        <button type="button" className="lx-btn ghost" onClick={onCancel}>Abbrechen</button>
        {!isNew && (confirm ? (
          <span className="flex items-center gap-2 flex-wrap ml-auto">
            <span className="text-[13px] text-[var(--down)]">Projekt löschen? Todos wandern nach „Ohne Projekt“.</span>
            <button type="button" className="lx-btn danger" onClick={() => onDelete(project)}>Ja, löschen</button>
            <button type="button" className="lx-btn ghost" onClick={() => setConfirm(false)}>Nein</button>
          </span>
        ) : (
          <button type="button" className="lx-btn danger ml-auto" onClick={() => setConfirm(true)}>
            <Trash2 size={14} strokeWidth={1.6} aria-hidden="true" />
            <span>Projekt löschen</span>
          </button>
        ))}
      </div>
    </form>
  );
}

function ProjectLink({ link }) {
  if (!link) return null;
  if (/^https?:\/\//i.test(link)) {
    return (
      <a href={link} target="_blank" rel="noreferrer" className="lx-link text-[13px] break-all">
        <ExternalLink size={12} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />
        <span>{link.replace(/^https?:\/\//i, '')}</span>
      </a>
    );
  }
  return <span className="lx-num text-[12px] text-[var(--txt2)] break-all">{link}</span>;
}

/* ---------- Seite ---------- */
export default function ProjectsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [openIds, setOpenIds] = useState(null);
  const [editing, setEditing] = useState(null);
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [addFocus, setAddFocus] = useState({ id: null, n: 0 });
  const { askAbout, assistantName } = useAssistant();

  const load = useCallback(async (silent = false) => {
    if (!silent) { setLoading(true); setError(null); }
    try {
      const d = await api('/api/projects/overview');
      setData({ projects: d.projects || [], unassigned: d.unassigned || [], goals: d.goals || [] });
      if (!silent) setError(null);
    } catch (e) {
      if (silent) setActionError(`Aktualisieren fehlgeschlagen: ${e.message}`);
      else setError(e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    try {
      setShowDone(localStorage.getItem(LS_DONE) === '1');
      const stored = JSON.parse(localStorage.getItem(LS_OPEN) || 'null');
      if (Array.isArray(stored)) setOpenIds(new Set(stored));
    } catch {}
  }, []);

  useEffect(() => {
    if (openIds !== null || !data) return;
    setOpenIds(new Set(data.projects.filter(p => p.status === 'active' && p.open_count > 0).map(p => p.id)));
  }, [data, openIds]);

  const toggleOpen = (id) => {
    const next = new Set(openIds || []);
    if (next.has(id)) next.delete(id); else next.add(id);
    setOpenIds(next);
    try { localStorage.setItem(LS_OPEN, JSON.stringify([...next])); } catch {}
  };

  const toggleShowDone = () => {
    const next = !showDone;
    setShowDone(next);
    try { localStorage.setItem(LS_DONE, next ? '1' : '0'); } catch {}
  };

  const applyLocal = useCallback((fn) => {
    setData(prev => {
      if (!prev) return prev;
      const all = fn([...prev.projects.flatMap(p => p.todos), ...prev.unassigned]);
      const ids = new Set(prev.projects.map(p => p.id));
      const projects = prev.projects.map(p => {
        const todos = all.filter(t => t.project_id === p.id).sort(compareTodos);
        return { ...p, ...projectStats(p, todos), todos };
      }).sort(compareProjects);
      const unassigned = all.filter(t => t.project_id == null || !ids.has(t.project_id)).sort(compareTodos);
      return { ...prev, projects, unassigned };
    });
  }, []);

  const withBusy = async (id, fn) => {
    setBusyIds(prev => new Set(prev).add(id));
    setActionError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setActionError(e.message);
      await load(true);
      return false;
    } finally {
      setBusyIds(prev => { const n = new Set(prev); n.delete(id); return n; });
    }
  };

  const patchTodo = (todo, patch) => withBusy(`t${todo.id}`, async () => {
    applyLocal(all => all.map(t => (t.id === todo.id ? { ...t, ...patch } : t)));
    const updated = await api(`/api/todos/${todo.id}`, 'PATCH', patch);
    applyLocal(all => all.map(t => (t.id === todo.id ? updated : t)));
  });

  const toggleTodo = (todo) => patchTodo(todo, { status: todo.status === 'done' ? 'pending' : 'done' });

  const deleteTodo = (todo) => withBusy(`t${todo.id}`, async () => {
    await api(`/api/todos/${todo.id}`, 'DELETE');
    applyLocal(all => all.filter(t => t.id !== todo.id));
  });

  const createTodo = (payload) => withBusy('new-todo', async () => {
    const created = await api('/api/todos/create', 'POST', payload);
    applyLocal(all => [...all, created]);
  });

  const saveProject = (project) => async (payload) => {
    const ok = await withBusy('project', async () => {
      if (project) await api(`/api/projects/${project.id}`, 'PATCH', payload);
      else {
        const created = await api('/api/projects/create', 'POST', payload);
        setOpenIds(prev => new Set(prev || []).add(created.id));
      }
      await load(true);
    });
    if (ok) setEditing(null);
  };

  const patchProject = (project, patch) => withBusy(`p${project.id}`, async () => {
    setData(prev => prev && ({ ...prev, projects: prev.projects.map(p => (p.id === project.id ? { ...p, ...patch } : p)).sort(compareProjects) }));
    await api(`/api/projects/${project.id}`, 'PATCH', patch);
    await load(true);
  });

  const deleteProject = async (project) => {
    const ok = await withBusy('project', async () => {
      await api(`/api/projects/${project.id}`, 'DELETE');
      await load(true);
    });
    if (ok) setEditing(null);
  };

  const projects = data?.projects || [];
  const unassigned = data?.unassigned || [];
  const goals = data?.goals || [];
  const categories = useMemo(
    () => [...new Set([...Object.keys(categoryLabels), ...projects.map(p => p.category).filter(Boolean)])],
    [projects],
  );

  const view = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pick = (todos, nameMatch) => todos.filter(t =>
      (showDone || isOpen(t)) && (!q || nameMatch || (t.title || '').toLowerCase().includes(q)));
    const groups = [];
    for (const p of projects) {
      if (filter !== 'all' && p.status !== filter) continue;
      const nameMatch = !!q && (p.name || '').toLowerCase().includes(q);
      const todos = pick(p.todos, nameMatch);
      const todoMatch = !!q && p.todos.some(t => (t.title || '').toLowerCase().includes(q));
      if (q && !nameMatch && !todoMatch) continue;
      groups.push({ project: p, todos, forceOpen: !!q && todos.length > 0 && todoMatch });
    }
    const loose = pick(unassigned, false);
    const looseMatch = !q || unassigned.some(t => (t.title || '').toLowerCase().includes(q));
    return { groups, loose, showLoose: unassigned.length > 0 && looseMatch, searching: !!q };
  }, [projects, unassigned, filter, query, showDone]);

  const counts = useMemo(() => {
    const c = { all: projects.length, active: 0, paused: 0, completed: 0 };
    projects.forEach(p => { if (c[p.status] !== undefined) c[p.status] += 1; });
    return c;
  }, [projects]);

  const filters = [
    { key: 'all', label: 'Alle' },
    { key: 'active', label: 'Aktiv' },
    { key: 'paused', label: 'Pausiert' },
    { key: 'completed', label: 'Fertig' },
  ];

  if (loading) return <LoadingState title="Projekte" label="Projekte und Todos werden geladen …" />;
  if (error) return <ErrorState error={error} onRetry={() => load()} />;

  const openTotal = projects.reduce((n, p) => n + p.open_count, 0) + unassigned.filter(isOpen).length;
  const isExpanded = (id, forceOpen) => forceOpen || !!openIds?.has(id);

  const projectAskCtx = (p) => ({
    type: 'project',
    id: p.id,
    title: p.name,
    description: p.description || '',
    status: statusLabels[p.status] || p.status,
    notes: `${p.open_count} offen, ${p.done_count} erledigt (${p.progress_effective}%)${p.link ? `, Link: ${p.link}` : ''}`,
  });

  const projectActions = (p, expanded) => {
    const busy = busyIds.has(`p${p.id}`) || busyIds.has('project');
    const isUrl = /^https?:\/\//i.test(p.link || '');
    return [
      { key: 'edit', label: 'Bearbeiten', icon: Pencil, keepFocus: true, onSelect: () => setEditing(p.id) },
      {
        key: 'status', label: 'Status', icon: CircleDot, disabled: busy,
        items: Object.keys(statusLabels).map(st => ({
          key: `status-${st}`, label: statusLabels[st], checked: p.status === st,
          onSelect: () => { if (p.status !== st) patchProject(p, { status: st }); },
        })),
      },
      {
        key: 'add-todo', label: 'Todo hinzufügen', icon: Plus, keepFocus: true,
        onSelect: () => {
          if (!expanded) toggleOpen(p.id);
          setAddFocus(prev => ({ id: p.id, n: prev.n + 1 }));
          // Signal nur einmal auswerten (sonst fokussiert ein späteres Wieder-Aufklappen erneut)
          setTimeout(() => setAddFocus(prev => ({ ...prev, id: null })), 400);
        },
      },
      { key: 'ask', label: `${assistantName} fragen`, icon: Sparkles, onSelect: () => askAbout(projectAskCtx(p)) },
      p.link && isUrl && {
        key: 'open-link', label: 'Link öffnen', icon: ExternalLink, separatorBefore: true,
        onSelect: () => window.open(p.link, '_blank', 'noopener,noreferrer'),
      },
      p.link && !isUrl && {
        key: 'copy-path', label: 'Pfad kopieren', icon: Copy, separatorBefore: true,
        onSelect: async () => { if (!(await copyText(p.link))) setActionError('Kopieren nicht möglich'); },
      },
      {
        key: 'expand', label: expanded ? 'Zuklappen' : 'Aufklappen', icon: ChevronsUpDown, separatorBefore: !p.link,
        onSelect: () => toggleOpen(p.id),
      },
      {
        key: 'delete', label: 'Löschen', icon: Trash2, danger: true, separatorBefore: true, disabled: busy,
        confirmLabel: 'Wirklich löschen? Todos wandern nach „Ohne Projekt“.',
        onSelect: () => deleteProject(p),
      },
    ];
  };

  const todoList = (todos, emptyText) => (
    todos.length === 0 ? (
      <p className="text-[13px] text-[var(--dim)] px-4 py-3 border-t border-[var(--line)]">{emptyText}</p>
    ) : (
      <ul className="list-none m-0 p-0">
        {todos.map(t => (
          <TodoRow key={t.id} todo={t} projects={projects} busy={busyIds.has(`t${t.id}`)}
            onToggle={toggleTodo} onPatch={patchTodo} onDelete={deleteTodo} />
        ))}
      </ul>
    )
  );

  const emptyTodosText = (all) => {
    if (view.searching) return 'Kein Todo passt zur Suche.';
    if (all.length === 0) return 'Noch keine Todos.';
    return `Alles erledigt (${all.length}). „Erledigte zeigen“ blendet sie ein.`;
  };

  return (
    <div>
      <header className="lx-head">
        <div>
          <h1>Projekte</h1>
          <span className="lx-sub">
            <span className="lx-num">{counts.active}</span> aktiv · <span className="lx-num">{openTotal}</span> Todos offen
          </span>
        </div>
        <div className="flex items-center gap-2">
          <a href="/widget" target="_blank" rel="noreferrer" data-track="projects-widget-link" className="lx-btn" title="Kompakte Ansicht für ein kleines Fenster">
            <PanelTop size={15} strokeWidth={1.6} aria-hidden="true" />
            <span>Widget</span>
          </a>
          <button type="button" data-track="projects-new-project" onClick={() => setEditing(editing === 'new' ? null : 'new')} className="lx-btn primary">
            <PhIcon name="plus" size={16} />
            <span>Projekt</span>
          </button>
        </div>
      </header>

      <div className="mb-4">
        <SearchBar value={query} onChange={setQuery} placeholder="Projekte und Todos durchsuchen…" />
      </div>

      <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
        <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Projektstatus filtern">
          {filters.map(f => (
            <button
              key={f.key}
              type="button"
              data-track="projects-filter-status"
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={`lx-chip ${filter === f.key ? 'on' : ''}`}
            >
              <span>{f.label}</span>
              <span className="lx-num opacity-75">{counts[f.key]}</span>
            </button>
          ))}
        </div>
        <button type="button" data-track="projects-toggle-done" className="pj-switch" role="switch" aria-checked={showDone} onClick={toggleShowDone}>
          <i aria-hidden="true" />
          <span>Erledigte zeigen</span>
        </button>
      </div>

      {actionError && (
        <div className="lx-block mb-4 flex items-center gap-3 text-[14px] text-[var(--down)]" data-st="down" role="alert">
          <PhIcon name="x" size={18} className="shrink-0" />
          <span className="flex-1">Hat nicht geklappt: {actionError}</span>
          <button type="button" className="pj-icon" onClick={() => setActionError(null)} aria-label="Meldung schließen">
            <PhIcon name="x" size={16} />
          </button>
        </div>
      )}

      {editing === 'new' && (
        <ProjectForm categories={categories} goals={goals} hasTodos={false} onSave={saveProject(null)} onCancel={() => setEditing(null)} />
      )}

      {view.groups.length === 0 && !view.showLoose ? (
        <EmptyState
          title={view.searching ? 'Keine Ergebnisse' : 'Keine Projekte'}
          description={view.searching ? `Nichts für „${query}“ gefunden.` : filter !== 'all' ? 'Kein Projekt mit diesem Status.' : 'Lege dein erstes Projekt an.'}
          actionLabel={!view.searching && filter === 'all' ? 'Projekt erstellen' : null}
          onAction={!view.searching && filter === 'all' ? () => setEditing('new') : null}
        />
      ) : (
        <div className="space-y-4">
          {view.groups.map(({ project: p, todos, forceOpen }) => {
            const expanded = isExpanded(p.id, forceOpen);
            const pct = p.progress_effective;
            return (
              <section key={p.id} className="lx-block !p-0" data-st={statusStrip[p.status]} data-project-id={p.id}>
                {editing === p.id ? (
                  <ProjectForm project={p} categories={categories} goals={goals} hasTodos={p.todo_count > 0}
                    onSave={saveProject(p)} onDelete={deleteProject} onCancel={() => setEditing(null)} />
                ) : (
                  <ItemMenu actions={projectActions(p, expanded)} label={`Aktionen für Projekt „${p.name}“`} asChild>
                    <div className="flex items-start">
                      <button type="button" data-track="projects-accordion" className="pj-head" aria-expanded={expanded} onClick={() => toggleOpen(p.id)}>
                        <div className="flex items-start gap-2.5">
                          <span className="text-[var(--dim)] mt-0.5 shrink-0" aria-hidden="true">
                            {expanded ? <ChevronDown size={18} strokeWidth={1.6} /> : <ChevronRight size={18} strokeWidth={1.6} />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="pj-name">{p.name}</span>
                              <span className={`lx-tag ${statusTag[p.status] || ''}`}>{statusLabels[p.status] || p.status}</span>
                              <span className="lx-tag">{categoryLabels[p.category] || p.category}</span>
                              {(p.linked_goals || []).map(g => (
                                <span key={g.id} className="lx-tag acc" title={`Ziel (${HORIZON_LABEL[g.horizon] || g.horizon}): ${g.title}`}>
                                  <Target size={11} strokeWidth={1.6} aria-hidden="true" />
                                  <span>{g.title}</span>
                                </span>
                              ))}
                            </div>
                            {p.description && <p className="lx-meta mt-1.5 pj-clamp">{p.description}</p>}
                            <div className="flex items-center gap-3 mt-3">
                              <div className="lx-bar flex-1" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                                <i style={{ width: `${pct}%` }} />
                              </div>
                              <span className="lx-num text-[13px] text-[var(--txt2)] w-10 text-right">{pct}%</span>
                            </div>
                            <div className="flex gap-x-4 gap-y-1 mt-2 text-[13px] text-[var(--dim)] flex-wrap items-center">
                              <span><span className="lx-num text-[var(--txt)] font-medium">{p.open_count}</span> offen</span>
                              <span><span className="lx-num text-[var(--txt)] font-medium">{p.done_count}</span> erledigt</span>
                              {p.hot_count > 0 && <span className="text-[var(--warn)]"><span className="lx-num">{p.hot_count}</span> dringend/hoch</span>}
                              {!p.progress_auto && <span>Fortschritt manuell</span>}
                            </div>
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center gap-1 mt-2 mr-2 shrink-0">
                        <AskButton compact context={projectAskCtx(p)} />
                        <ItemMenuButton actions={projectActions(p, expanded)} label={`Aktionen für Projekt „${p.name}“`} track="projects-menu" />
                      </div>
                    </div>
                  </ItemMenu>
                )}

                {expanded && editing !== p.id && (
                  <div>
                    {p.link && <div className="px-4 pb-3 pl-[44px]"><ProjectLink link={p.link} /></div>}
                    {todoList(todos, emptyTodosText(p.todos))}
                    <AddTodo projectId={p.id} onCreate={createTodo} focusSignal={addFocus.id === p.id ? addFocus.n : 0} />
                  </div>
                )}
              </section>
            );
          })}

          {view.showLoose && (() => {
            const expanded = isExpanded(UNASSIGNED, view.searching && view.loose.length > 0);
            const openCount = unassigned.filter(isOpen).length;
            return (
              <section className="lx-block !p-0" data-project-id="none">
                <button type="button" className="pj-head w-full" aria-expanded={expanded} onClick={() => toggleOpen(UNASSIGNED)}>
                  <div className="flex items-start gap-2.5">
                    <span className="text-[var(--dim)] mt-0.5 shrink-0" aria-hidden="true">
                      {expanded ? <ChevronDown size={18} strokeWidth={1.6} /> : <ChevronRight size={18} strokeWidth={1.6} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Inbox size={16} strokeWidth={1.6} className="text-[var(--dim)]" aria-hidden="true" />
                        <span className="pj-name">Ohne Projekt</span>
                      </div>
                      <div className="flex gap-4 mt-1.5 text-[13px] text-[var(--dim)]">
                        <span><span className="lx-num text-[var(--txt)] font-medium">{openCount}</span> offen</span>
                        <span><span className="lx-num text-[var(--txt)] font-medium">{unassigned.length - openCount}</span> erledigt</span>
                      </div>
                    </div>
                  </div>
                </button>
                {expanded && (
                  <div>
                    {todoList(view.loose, emptyTodosText(unassigned))}
                    <AddTodo projectId={null} onCreate={createTodo} />
                  </div>
                )}
              </section>
            );
          })()}
        </div>
      )}
    </div>
  );
}
