'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Pencil, Trash2, FolderOpen, Plus, Minus, Sparkles } from 'lucide-react';
import { LoadingState, EmptyState, ErrorState } from '@/components/States';
import { PhIcon } from '@/components/PhosphorIcons';
import { AskButton } from '@/components/AskButton';
import { useAssistant } from '@/components/AssistantProvider';
import { ItemMenu, ItemMenuButton } from '@/components/ItemMenu';
import { api } from '@/components/TodoBits';
import {
  GOAL_HORIZONS,
  GOAL_STATUSES,
  HORIZON_LABEL,
  GOAL_STATUS_LABEL,
  GOAL_STATUS_TAG,
} from '@/lib/goals';

const STATUS_STRIP = { active: 'up', paused: 'degraded', achieved: 'acc' };

const EMPTY_FORM = {
  title: '',
  why: '',
  horizon: 'month',
  status: 'active',
  progress: 0,
  linked_project_ids: [],
  notes: '',
};

function GoalForm({ goal, projects, onSave, onDelete, onCancel }) {
  const isNew = !goal;
  const [form, setForm] = useState(() => ({
    ...EMPTY_FORM,
    ...(goal
      ? {
          title: goal.title || '',
          why: goal.why || '',
          horizon: goal.horizon || 'month',
          status: goal.status || 'active',
          progress: goal.progress || 0,
          linked_project_ids: Array.isArray(goal.linked_project_ids) ? goal.linked_project_ids : [],
          notes: goal.notes || '',
        }
      : {}),
  }));
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const toggleProject = (pid) => {
    setForm(prev => {
      const has = prev.linked_project_ids.includes(pid);
      return {
        ...prev,
        linked_project_ids: has
          ? prev.linked_project_ids.filter(id => id !== pid)
          : [...prev.linked_project_ids, pid],
      };
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || saving) return;
    setSaving(true);
    await onSave({
      title: form.title.trim(),
      why: form.why.trim(),
      horizon: form.horizon,
      status: form.status,
      progress: Math.max(0, Math.min(100, parseInt(form.progress, 10) || 0)),
      linked_project_ids: form.linked_project_ids,
      notes: form.notes.trim(),
    });
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className={isNew ? 'lx-panel acc mb-6' : 'p-4'}>
      <div className="flex items-center justify-between mb-4">
        <h3>{isNew ? 'Neues Ziel' : 'Ziel bearbeiten'}</h3>
        <button type="button" onClick={onCancel} className="pj-icon -mr-2" aria-label="Schließen">
          <PhIcon name="x" size={18} />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="sm:col-span-3">
          <span className="lx-label mb-1">Titel</span>
          <input
            required
            autoFocus
            className="lx-input"
            value={form.title}
            onChange={e => setForm({ ...form, title: e.target.value })}
            placeholder="Woran willst du arbeiten?"
            aria-label="Titel"
          />
        </label>

        <label className="sm:col-span-3">
          <span className="lx-label mb-1">Warum?</span>
          <input
            className="lx-input"
            value={form.why}
            onChange={e => setForm({ ...form, why: e.target.value })}
            placeholder="Was macht dieses Ziel wichtig?"
            aria-label="Warum"
          />
        </label>

        <label>
          <span className="lx-label mb-1">Horizont</span>
          <select
            className="lx-input"
            value={form.horizon}
            onChange={e => setForm({ ...form, horizon: e.target.value })}
            aria-label="Horizont"
          >
            {GOAL_HORIZONS.map(h => (
              <option key={h} value={h}>{HORIZON_LABEL[h]}</option>
            ))}
          </select>
        </label>

        <label>
          <span className="lx-label mb-1">Status</span>
          <select
            className="lx-input"
            value={form.status}
            onChange={e => setForm({ ...form, status: e.target.value })}
            aria-label="Status"
          >
            {GOAL_STATUSES.map(s => (
              <option key={s} value={s}>{GOAL_STATUS_LABEL[s]}</option>
            ))}
          </select>
        </label>

        <label>
          <span className="lx-label mb-1">Fortschritt ({form.progress}%)</span>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min="0"
              max="100"
              value={form.progress}
              onChange={e => setForm({ ...form, progress: Number(e.target.value) })}
              className="flex-1 accent-[var(--acc)]"
              aria-label="Fortschritt Regler"
            />
            <input
              type="number"
              min="0"
              max="100"
              value={form.progress}
              onChange={e => setForm({ ...form, progress: Number(e.target.value) })}
              className="lx-input lx-num !w-20"
              aria-label="Fortschritt Prozent"
            />
          </div>
        </label>

        <div className="sm:col-span-3">
          <span className="lx-label mb-2">Verknüpfte Projekte</span>
          {projects.length === 0 ? (
            <p className="lx-meta m-0">Noch keine Projekte vorhanden.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {projects.map(p => {
                const selected = form.linked_project_ids.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleProject(p.id)}
                    className={`lx-chip ${selected ? 'on' : ''}`}
                  >
                    <FolderOpen size={13} strokeWidth={1.6} aria-hidden="true" />
                    <span>{p.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <label className="sm:col-span-3">
          <span className="lx-label mb-1">Notizen</span>
          <textarea
            rows={3}
            className="lx-input"
            value={form.notes}
            onChange={e => setForm({ ...form, notes: e.target.value })}
            placeholder="Meilensteine, Gedanken, Kriterien …"
            aria-label="Notizen"
          />
        </label>
      </div>

      <div className="flex items-center gap-2 mt-4 flex-wrap">
        <button type="submit" className="lx-btn primary" disabled={saving || !form.title.trim()}>
          Speichern
        </button>
        <button type="button" className="lx-btn ghost" onClick={onCancel}>
          Abbrechen
        </button>
        {!isNew && (
          confirm ? (
            <span className="flex items-center gap-2 flex-wrap ml-auto">
              <span className="text-[13px] text-[var(--down)]">Ziel wirklich löschen?</span>
              <button type="button" className="lx-btn danger" onClick={() => onDelete(goal)}>Ja, löschen</button>
              <button type="button" className="lx-btn ghost" onClick={() => setConfirm(false)}>Nein</button>
            </span>
          ) : (
            <button type="button" className="lx-btn danger ml-auto" onClick={() => setConfirm(true)}>
              <Trash2 size={14} strokeWidth={1.6} aria-hidden="true" />
              <span>Ziel löschen</span>
            </button>
          )
        )}
      </div>
    </form>
  );
}

export default function GoalsPage() {
  const [goals, setGoals] = useState(null);
  const [projects, setProjects] = useState([]);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [horizonFilter, setHorizonFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const { askAbout, assistantName } = useAssistant();

  const load = useCallback(async (silent = false) => {
    if (!silent) setError(null);
    try {
      const [g, p] = await Promise.all([
        api('/api/goals'),
        api('/api/projects').catch(() => []),
      ]);
      setGoals(Array.isArray(g) ? g : []);
      setProjects(Array.isArray(p) ? p : []);
    } catch (e) {
      if (silent) setActionError(e.message);
      else setError(e.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const saveGoal = (goal) => async (payload) => {
    setActionError(null);
    try {
      if (goal) {
        await api(`/api/goals/${goal.id}`, 'PATCH', payload);
      } else {
        await api('/api/goals', 'POST', payload);
      }
      setEditing(null);
      await load(true);
    } catch (e) {
      setActionError(e.message);
    }
  };

  const deleteGoal = async (goal) => {
    setActionError(null);
    try {
      await api(`/api/goals/${goal.id}`, 'DELETE');
      setEditing(null);
      await load(true);
    } catch (e) {
      setActionError(e.message);
    }
  };

  const stepProgress = async (goal, delta) => {
    const next = Math.max(0, Math.min(100, (goal.progress || 0) + delta));
    const nextStatus = next === 100 && goal.status === 'active' ? 'achieved' : goal.status;
    setBusyId(goal.id);
    setGoals(prev => (prev || []).map(g => (g.id === goal.id ? { ...g, progress: next, status: nextStatus } : g)));
    try {
      await api(`/api/goals/${goal.id}`, 'PATCH', { progress: next, status: nextStatus });
    } catch (e) {
      setActionError(e.message);
      await load(true);
    } finally {
      setBusyId(null);
    }
  };

  const goalAskCtx = (goal) => ({
    type: 'goal',
    id: goal.id,
    title: goal.title,
    description: goal.why || '',
    status: `${GOAL_STATUS_LABEL[goal.status] || goal.status} (${goal.progress}%)`,
    project: (goal.linked_projects || []).map(p => p.name).join(', '),
    notes: goal.notes || '',
  });

  // Genau die Aktionen, die die Karte schon hat: Bearbeiten, ±10 %, fragen, Löschen (bisher im Formular)
  const goalActions = (goal) => [
    { key: 'edit', label: 'Bearbeiten', icon: Pencil, keepFocus: true, onSelect: () => setEditing(goal.id) },
    {
      key: 'plus10', label: 'Fortschritt +10 %', icon: Plus, separatorBefore: true,
      disabled: busyId === goal.id || goal.progress >= 100, onSelect: () => stepProgress(goal, 10),
    },
    {
      key: 'minus10', label: 'Fortschritt −10 %', icon: Minus,
      disabled: busyId === goal.id || goal.progress <= 0, onSelect: () => stepProgress(goal, -10),
    },
    { key: 'ask', label: `${assistantName} fragen`, icon: Sparkles, separatorBefore: true, onSelect: () => askAbout(goalAskCtx(goal)) },
    {
      key: 'delete', label: 'Löschen', icon: Trash2, danger: true, separatorBefore: true, confirmLabel: 'Ziel wirklich löschen?',
      onSelect: () => deleteGoal(goal),
    },
  ];

  const filtered = useMemo(() => {
    return (goals || []).filter(g => {
      if (horizonFilter !== 'all' && g.horizon !== horizonFilter) return false;
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      return true;
    });
  }, [goals, horizonFilter, statusFilter]);

  const grouped = useMemo(() => {
    return GOAL_HORIZONS
      .map(h => ({ horizon: h, label: HORIZON_LABEL[h], items: filtered.filter(g => g.horizon === h) }))
      .filter(group => group.items.length > 0);
  }, [filtered]);

  const counts = useMemo(() => {
    const list = goals || [];
    return {
      active: list.filter(g => g.status === 'active').length,
      achieved: list.filter(g => g.status === 'achieved').length,
      total: list.length,
    };
  }, [goals]);

  if (goals === null && !error) return <LoadingState title="Ziele" label="Ziele werden geladen …" />;
  if (error && goals === null) return <ErrorState error={error} onRetry={() => load()} />;

  return (
    <div>
      <header className="lx-head">
        <div>
          <h1>Ziele</h1>
          <span className="lx-sub">
            <span className="lx-num">{counts.active}</span> aktiv · <span className="lx-num">{counts.achieved}</span> erreicht · Woche bis Leben
          </span>
        </div>
        <button
          type="button"
          onClick={() => setEditing(editing === 'new' ? null : 'new')}
          className="lx-btn primary"
        >
          <PhIcon name="plus" size={16} />
          <span>Ziel</span>
        </button>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Horizont filtern">
          <button
            type="button"
            aria-pressed={horizonFilter === 'all'}
            onClick={() => setHorizonFilter('all')}
            className={`lx-chip ${horizonFilter === 'all' ? 'on' : ''}`}
          >
            Alle
          </button>
          {GOAL_HORIZONS.map(h => (
            <button
              key={h}
              type="button"
              aria-pressed={horizonFilter === h}
              onClick={() => setHorizonFilter(h)}
              className={`lx-chip ${horizonFilter === h ? 'on' : ''}`}
            >
              {HORIZON_LABEL[h]}
            </button>
          ))}
        </div>

        <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Status filtern">
          {[
            { key: 'active', label: 'Aktiv' },
            { key: 'achieved', label: 'Erreicht' },
            { key: 'paused', label: 'Pausiert' },
            { key: 'all', label: 'Alle Status' },
          ].map(s => (
            <button
              key={s.key}
              type="button"
              aria-pressed={statusFilter === s.key}
              onClick={() => setStatusFilter(s.key)}
              className={`lx-chip ${statusFilter === s.key ? 'on' : ''}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {actionError && (
        <div className="lx-block mb-4 text-[13px] text-[var(--down)]" data-st="down" role="alert">
          Fehler: {actionError}
        </div>
      )}

      {editing === 'new' && (
        <GoalForm projects={projects} onSave={saveGoal(null)} onCancel={() => setEditing(null)} />
      )}

      {grouped.length === 0 ? (
        <EmptyState
          title="Keine passenden Ziele"
          description={counts.total === 0 ? 'Lege dein erstes Ziel an und verknüpfe es bei Bedarf mit Projekten.' : 'Für den aktuellen Filter gibt es keine Ziele.'}
          actionLabel={counts.total === 0 ? 'Ziel erstellen' : null}
          onAction={counts.total === 0 ? () => setEditing('new') : null}
        />
      ) : (
        <div className="space-y-8">
          {grouped.map((group, gi) => (
            <section key={group.horizon} aria-label={`Horizont ${group.label}`}>
              <div className="lx-sec-head">
                <h2 className="lx-sec-title">
                  <span className="lx-sec-num" aria-hidden="true">{String(gi + 1).padStart(2, '0')}</span>
                  <span>{group.label}</span>
                  <span className="lx-num text-[13px] text-[var(--dim)] font-normal">{group.items.length}</span>
                </h2>
              </div>

              <div className="space-y-3">
                {group.items.map(goal => (
                  <article key={goal.id} className="lx-block" data-st={STATUS_STRIP[goal.status]} data-goal-id={goal.id}>
                    {editing === goal.id ? (
                      <GoalForm
                        goal={goal}
                        projects={projects}
                        onSave={saveGoal(goal)}
                        onDelete={deleteGoal}
                        onCancel={() => setEditing(null)}
                      />
                    ) : (
                      <ItemMenu actions={goalActions(goal)} label={`Aktionen für Ziel „${goal.title}“`} asChild>
                        <div>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-[17px]">{goal.title}</h3>
                                <span className="lx-tag acc">{HORIZON_LABEL[goal.horizon] || goal.horizon}</span>
                                <span className={`lx-tag ${GOAL_STATUS_TAG[goal.status] || ''}`}>
                                  {GOAL_STATUS_LABEL[goal.status] || goal.status}
                                </span>
                              </div>
                              {goal.why && (
                                <p className="text-[14px] text-[var(--txt2)] mt-1.5 mb-0">{goal.why}</p>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <AskButton compact context={goalAskCtx(goal)} />
                              <ItemMenuButton actions={goalActions(goal)} label={`Aktionen für Ziel „${goal.title}“`} track="goals-menu" />
                            </div>
                          </div>

                          {/* Fortschritt */}
                          <div className="flex items-center gap-3 mt-4">
                            <button
                              type="button"
                              disabled={busyId === goal.id || goal.progress <= 0}
                              onClick={() => stepProgress(goal, -10)}
                              className="lx-btn !min-h-[26px] !px-2 lx-num text-[12px]"
                              aria-label="Fortschritt minus 10 Prozent"
                            >
                              -10
                            </button>
                            <div
                              className={`lx-bar flex-1 ${goal.status === 'achieved' ? 'acc' : ''}`}
                              role="progressbar"
                              aria-valuenow={goal.progress}
                              aria-valuemin={0}
                              aria-valuemax={100}
                            >
                              <i style={{ width: `${goal.progress}%` }} />
                            </div>
                            <span className="lx-num text-[13px] text-[var(--txt2)] w-10 text-right">{goal.progress}%</span>
                            <button
                              type="button"
                              disabled={busyId === goal.id || goal.progress >= 100}
                              onClick={() => stepProgress(goal, 10)}
                              className="lx-btn !min-h-[26px] !px-2 lx-num text-[12px]"
                              aria-label="Fortschritt plus 10 Prozent"
                            >
                              +10
                            </button>
                          </div>

                          {/* Verknüpfte Projekte */}
                          {goal.linked_projects?.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-[var(--line)]">
                              <span className="lx-label mr-1">Projekte</span>
                              {goal.linked_projects.map(p => (
                                <Link key={p.id} href="/projects" className="lx-tag hover:text-[var(--acc)]">
                                  <FolderOpen size={11} strokeWidth={1.6} aria-hidden="true" />
                                  <span>{p.name}</span>
                                </Link>
                              ))}
                            </div>
                          )}

                          {goal.notes && (
                            <p className="text-[13px] text-[var(--dim)] whitespace-pre-wrap mt-3 mb-0 pt-2 border-t border-[var(--line)]">
                              {goal.notes}
                            </p>
                          )}
                        </div>
                      </ItemMenu>
                    )}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
