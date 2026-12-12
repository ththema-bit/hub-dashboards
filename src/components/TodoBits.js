'use client';
import { PhIcon } from '@/components/PhosphorIcons';

export const PRIORITIES = ['urgent', 'high', 'medium', 'low'];
export const PRIORITY_LABEL = { urgent: 'Dringend', high: 'Hoch', medium: 'Mittel', low: 'Niedrig' };
export const PRIORITY_BADGE = { urgent: 'down', high: 'warn', medium: 'acc2', low: '' };
export const TODO_STATUSES = ['pending', 'in_progress', 'done'];
export const TODO_STATUS_LABEL = { pending: 'Offen', in_progress: 'In Arbeit', done: 'Erledigt', archived: 'Archiviert' };

// fetch-Helfer: wirft bei HTTP-Fehlern mit der Fehlermeldung der API
export async function api(url, method = 'GET', body) {
  const res = await fetch(url, {
    method,
    cache: 'no-store',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* leere Antwort */ }
  if (!res.ok) throw new Error((data && data.error) || `HTTP ${res.status}`);
  return data;
}

// Eckiges Abhak-Kästchen im Lyx-2-Stil: Türkis gefüllt wenn erledigt, Flieder bei in_progress
export function TodoCheck({ todo, onToggle, disabled }) {
  const done = todo.status === 'done';
  return (
    <button
      type="button"
      className="pj-check"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `„${todo.title}“ wieder öffnen` : `„${todo.title}“ abhaken`}
      data-prio={todo.priority}
      data-done={done}
      data-progress={todo.status === 'in_progress'}
      disabled={disabled}
      onClick={() => onToggle(todo)}
    >
      <span className="pj-box">
        {done && <PhIcon name="check" size={14} />}
      </span>
    </button>
  );
}
