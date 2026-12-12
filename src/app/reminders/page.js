'use client';
import { useEffect, useState } from 'react';
import { Bell, Trash2 } from 'lucide-react';
import { LoadingState, EmptyState, ErrorState } from '@/components/States';
import { SystemSubnav } from '@/components/SystemSubnav';
import { PhIcon } from '@/components/PhosphorIcons';

const TYPE_LABELS = { once: 'Einmal', daily: 'Täglich', weekly: 'Wöchentlich' };

export default function RemindersPage() {
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: '', message: '', remind_at: '', type: 'once' });
  const [confirmId, setConfirmId] = useState(null);

  const loadReminders = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/reminders', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setReminders(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadReminders(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/reminders/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setForm({ title: '', message: '', remind_at: '', type: 'once' });
      setShowForm(false);
      loadReminders();
    } catch (e) {
      setError(e.message);
    }
  };

  const dismissReminder = async (id) => {
    try {
      const res = await fetch(`/api/reminders/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setConfirmId(null);
      loadReminders();
    } catch (e) {
      setError(e.message);
    }
  };

  const now = new Date();
  const overdue = reminders.filter(r => new Date(r.remind_at) < now);
  const upcoming = reminders.filter(r => new Date(r.remind_at) >= now);

  const renderRow = (r, isOverdue) => {
    const confirming = confirmId === r.id;
    return (
      <li key={r.id} className="py-4 flex items-start gap-3">
        <Bell
          size={18}
          strokeWidth={1.6}
          className={`mt-0.5 shrink-0 ${isOverdue ? 'text-[var(--down)]' : 'text-[var(--acc)]'}`}
          aria-hidden="true"
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[16px] font-semibold text-[var(--txt)]">{r.title}</span>
            <span className={`lx-tag ${isOverdue ? 'down' : ''}`}>
              {isOverdue ? 'Überfällig' : (TYPE_LABELS[r.type] || r.type)}
            </span>
            {isOverdue && r.type && <span className="lx-tag">{TYPE_LABELS[r.type] || r.type}</span>}
          </div>
          {r.message && <p className="text-[14px] text-[var(--txt2)] mt-1">{r.message}</p>}
          <div className={`lx-num text-[12px] mt-1.5 ${isOverdue ? 'text-[var(--down)]' : 'text-[var(--dim)]'}`}>
            {new Date(r.remind_at).toLocaleString('de-DE')}
          </div>
        </div>

        {confirming ? (
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <button type="button" onClick={() => dismissReminder(r.id)} className="lx-btn danger">Ja, löschen</button>
            <button type="button" onClick={() => setConfirmId(null)} className="lx-btn ghost">Abbrechen</button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmId(r.id)}
            className="pj-icon shrink-0"
            aria-label={`Erinnerung „${r.title}“ löschen`}
            title="Löschen"
          >
            <Trash2 size={16} strokeWidth={1.6} aria-hidden="true" />
          </button>
        )}
      </li>
    );
  };

  return (
    <div>
      <SystemSubnav />

      <header className="lx-head">
        <div>
          <h1>Erinnerungen</h1>
          <span className="lx-sub">
            <span className="lx-num">{upcoming.length}</span> kommend
            {overdue.length > 0 ? <> · <span className="lx-num text-[var(--down)]">{overdue.length}</span> überfällig</> : null}
          </span>
        </div>
        <button type="button" data-track="reminders-new" onClick={() => setShowForm(!showForm)} className="lx-btn primary">
          <PhIcon name="plus" size={16} />
          <span>Neue Erinnerung</span>
        </button>
      </header>

      {showForm && (
        <form onSubmit={handleSubmit} className="lx-panel acc mb-6">
          <div className="flex items-center justify-between mb-4">
            <h3>Neue Erinnerung</h3>
            <button type="button" onClick={() => setShowForm(false)} className="pj-icon -mr-2" aria-label="Formular schließen">
              <PhIcon name="x" size={18} />
            </button>
          </div>
          <div className="space-y-3">
            <label className="block">
              <span className="lx-label mb-1">Titel</span>
              <input required placeholder="Woran erinnern?" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}
                className="lx-input" autoFocus />
            </label>
            <label className="block">
              <span className="lx-label mb-1">Nachricht (optional)</span>
              <input placeholder="Zusatzinfo …" value={form.message} onChange={e => setForm({ ...form, message: e.target.value })}
                className="lx-input" />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px] gap-3">
              <label className="block">
                <span className="lx-label mb-1">Zeitpunkt</span>
                <input type="datetime-local" required value={form.remind_at} onChange={e => setForm({ ...form, remind_at: e.target.value })}
                  className="lx-input" />
              </label>
              <label className="block">
                <span className="lx-label mb-1">Rhythmus</span>
                <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} className="lx-input">
                  <option value="once">Einmal</option>
                  <option value="daily">Täglich</option>
                  <option value="weekly">Wöchentlich</option>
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
        <LoadingState label="Erinnerungen werden geladen …" />
      ) : error ? (
        <ErrorState error={error} onRetry={loadReminders} />
      ) : reminders.length === 0 ? (
        <EmptyState
          title="Keine Erinnerungen"
          description="Erstelle eine Erinnerung, damit wichtige Aufgaben rechtzeitig auftauchen."
          actionLabel="Erinnerung erstellen"
          onAction={() => setShowForm(true)}
        />
      ) : (
        <div className="space-y-8">
          {overdue.length > 0 && (
            <section className="lx-panel down" aria-label="Überfällige Erinnerungen">
              <span className="lx-label mb-2 text-[var(--down)]">Überfällig ({overdue.length})</span>
              <ul className="lx-list">
                {overdue.map(r => renderRow(r, true))}
              </ul>
            </section>
          )}

          {upcoming.length > 0 && (
            <section aria-label="Kommende Erinnerungen">
              <div className="lx-sec-head">
                <h2 className="lx-sec-title">
                  <span className="lx-sec-num" aria-hidden="true">01</span>
                  <span>Kommende</span>
                  <span className="lx-num text-[13px] text-[var(--dim)] font-normal">{upcoming.length}</span>
                </h2>
              </div>
              <ul className="lx-list">
                {upcoming.map(r => renderRow(r, false))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
