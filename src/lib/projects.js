// Gemeinsame Logik fuer Projekte + Todos (Server: /api/projects/overview, Client: /projects und /widget).
// Reine Funktionen, keine DB- oder Browser-Abhaengigkeit.

export const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };
export const PROJECT_STATUS_RANK = { active: 0, paused: 1, completed: 2, archived: 3 };

export const isOpen = (t) => t.status !== 'done' && t.status !== 'archived';
export const isHot = (t) => isOpen(t) && (t.priority === 'urgent' || t.priority === 'high');

// Todos: urgent > high > medium > low, dann Faelligkeit (ohne Datum zuletzt), dann neueste zuerst
export function compareTodos(a, b) {
  const pa = PRIORITY_RANK[a.priority] ?? 9;
  const pb = PRIORITY_RANK[b.priority] ?? 9;
  if (pa !== pb) return pa - pb;
  const da = a.due_date || '9999-12-31';
  const db = b.due_date || '9999-12-31';
  if (da !== db) return da < db ? -1 : 1;
  return (b.id || 0) - (a.id || 0);
}

// Zaehler + Fortschritt eines Projekts aus seinen Todos.
// Fortschritt: mit Todos = erledigt/gesamt, ohne Todos = gespeicherter progress-Wert.
export function projectStats(project, todos) {
  const total = todos.length;
  const done = todos.filter(t => t.status === 'done').length;
  const open = total - done;
  const hot = todos.filter(isHot).length;
  const stored = Number(project.progress) || 0;
  return {
    todo_count: total,
    done_count: done,
    open_count: open,
    hot_count: hot,
    progress_auto: total > 0,
    progress_effective: total > 0 ? Math.round((done / total) * 100) : stored,
  };
}

// Projekte: aktive zuerst, innerhalb nach Anzahl offener urgent/high Todos, dann sort_order, dann Name
export function compareProjects(a, b) {
  const sa = PROJECT_STATUS_RANK[a.status] ?? 9;
  const sb = PROJECT_STATUS_RANK[b.status] ?? 9;
  if (sa !== sb) return sa - sb;
  if ((a.hot_count || 0) !== (b.hot_count || 0)) return (b.hot_count || 0) - (a.hot_count || 0);
  if ((a.sort_order || 0) !== (b.sort_order || 0)) return (a.sort_order || 0) - (b.sort_order || 0);
  return String(a.name || '').localeCompare(String(b.name || ''), 'de');
}

// Baut aus Projekt- und Todo-Zeilen die Overview-Struktur.
export function buildOverview(projectRows, todoRows) {
  const byProject = new Map(projectRows.map(p => [p.id, []]));
  const unassigned = [];
  for (const t of todoRows) {
    const list = t.project_id != null ? byProject.get(t.project_id) : null;
    (list || unassigned).push(t); // auch Todos mit verwaister project_id landen in "Ohne Projekt"
  }
  const projects = projectRows.map(p => {
    const todos = (byProject.get(p.id) || []).sort(compareTodos);
    return { ...p, ...projectStats(p, todos), todos };
  }).sort(compareProjects);
  unassigned.sort(compareTodos);
  return {
    projects,
    unassigned,
    totals: {
      projects: projects.length,
      active_projects: projects.filter(p => p.status === 'active').length,
      todos: todoRows.length,
      open_todos: todoRows.filter(isOpen).length,
      done_todos: todoRows.filter(t => t.status === 'done').length,
    },
  };
}

// Faelligkeit: 'YYYY-MM-DD...' -> { label: '03.12.', overdue, today }
export function dueInfo(todo, now = new Date()) {
  if (!todo.due_date) return null;
  const day = String(todo.due_date).slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return { label: String(todo.due_date), overdue: false, today: false };
  const pad = (n) => String(n).padStart(2, '0');
  const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const sameYear = Number(m[1]) === now.getFullYear();
  return {
    label: `${m[3]}.${m[2]}.${sameYear ? '' : m[1]}`,
    overdue: isOpen(todo) && day < todayStr,
    today: day === todayStr,
  };
}
