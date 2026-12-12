// Helpers for Goals (Ziele) CRUD and Project <-> Goal linking.

export const GOAL_HORIZONS = ['week', 'month', 'year', 'life'];
export const GOAL_STATUSES = ['active', 'paused', 'achieved', 'archived'];

export const HORIZON_LABEL = {
  week: 'Woche',
  month: 'Monat',
  year: 'Jahr',
  life: 'Leben',
};

export const GOAL_STATUS_LABEL = {
  active: 'Aktiv',
  paused: 'Pausiert',
  achieved: 'Erreicht',
  archived: 'Archiviert',
};

export const GOAL_STATUS_TAG = {
  active: 'acc2',
  paused: 'warn',
  achieved: 'acc',
  archived: '',
};

const HORIZON_RANK = { week: 0, month: 1, year: 2, life: 3 };
const STATUS_RANK = { active: 0, paused: 1, achieved: 2, archived: 3 };

export function parseProjectIds(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    try { list = JSON.parse(raw); } catch { list = []; }
  }
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const n = Number(item);
    if (Number.isInteger(n) && n > 0 && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

export function hydrateGoal(row, projectMap = new Map()) {
  if (!row) return null;
  const linkedIds = parseProjectIds(row.linked_project_ids);
  const linkedProjects = linkedIds
    .map(id => projectMap.get(id))
    .filter(Boolean)
    .map(p => ({ id: p.id, name: p.name, status: p.status, progress: p.progress }));

  return {
    id: row.id,
    title: row.title,
    why: row.why || '',
    horizon: row.horizon || 'month',
    status: row.status || 'active',
    progress: Math.max(0, Math.min(100, Number(row.progress) || 0)),
    linked_project_ids: linkedIds,
    linked_projects: linkedProjects,
    notes: row.notes || '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function listGoals(db, { horizon = null, status = null } = {}) {
  const conds = [];
  const vals = [];
  if (horizon && GOAL_HORIZONS.includes(horizon)) {
    conds.push('horizon = ?');
    vals.push(horizon);
  }
  if (status && GOAL_STATUSES.includes(status)) {
    conds.push('status = ?');
    vals.push(status);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM goals ${where}`).all(...vals);
  const projects = db.prepare('SELECT id, name, status, progress FROM projects').all();
  const projectMap = new Map(projects.map(p => [p.id, p]));

  return rows
    .map(r => hydrateGoal(r, projectMap))
    .sort((a, b) =>
      (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) ||
      (HORIZON_RANK[a.horizon] ?? 9) - (HORIZON_RANK[b.horizon] ?? 9) ||
      (b.updated_at || '').localeCompare(a.updated_at || '') ||
      b.id - a.id
    );
}

export function getGoalById(db, id) {
  const row = db.prepare('SELECT * FROM goals WHERE id = ?').get(id);
  if (!row) return null;
  const projects = db.prepare('SELECT id, name, status, progress FROM projects').all();
  const projectMap = new Map(projects.map(p => [p.id, p]));
  return hydrateGoal(row, projectMap);
}

export function validateGoalInput(body, isPatch = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'Body muss ein JSON-Objekt sein';
  }
  if (!isPatch && (typeof body.title !== 'string' || !body.title.trim())) {
    return 'Titel ist erforderlich';
  }
  if (body.title !== undefined && (typeof body.title !== 'string' || !body.title.trim())) {
    return 'Titel darf nicht leer sein';
  }
  if (body.horizon !== undefined && !GOAL_HORIZONS.includes(body.horizon)) {
    return `horizon muss einer von ${GOAL_HORIZONS.join(', ')} sein`;
  }
  if (body.status !== undefined && !GOAL_STATUSES.includes(body.status)) {
    return `status muss einer von ${GOAL_STATUSES.join(', ')} sein`;
  }
  if (body.progress !== undefined) {
    const p = Number(body.progress);
    if (!Number.isFinite(p) || p < 0 || p > 100) {
      return 'progress muss zwischen 0 und 100 liegen';
    }
  }
  if (body.linked_project_ids !== undefined && !Array.isArray(body.linked_project_ids)) {
    return 'linked_project_ids muss ein Array sein';
  }
  return null;
}

// Updates goals.linked_project_ids so projectId belongs to exactly the given goalIds.
export function syncProjectGoals(db, projectId, goalIds) {
  const pid = Number(projectId);
  if (!Number.isInteger(pid) || pid <= 0) return;
  const desired = new Set(parseProjectIds(goalIds));
  const allGoals = db.prepare('SELECT id, linked_project_ids FROM goals').all();
  const upd = db.prepare("UPDATE goals SET linked_project_ids = ?, updated_at = datetime('now') WHERE id = ?");

  for (const g of allGoals) {
    const cur = parseProjectIds(g.linked_project_ids);
    const has = cur.includes(pid);
    const shouldHave = desired.has(g.id);
    if (has && !shouldHave) {
      upd.run(JSON.stringify(cur.filter(x => x !== pid)), g.id);
    } else if (!has && shouldHave) {
      upd.run(JSON.stringify([...cur, pid]), g.id);
    }
  }
}

export function unlinkProjectFromGoals(db, projectId) {
  syncProjectGoals(db, projectId, []);
}
