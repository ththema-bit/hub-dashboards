// Shared helpers for Assistant sessions, messages, context prompts, and Hermes SSE formatting.

export const MAIN_SESSION_KEY = 'hub:main';

export function normalizeSessionKey(raw) {
  const s = String(raw || '').trim();
  if (!s) return MAIN_SESSION_KEY;
  const cleaned = s.replace(/[^a-zA-Z0-9:_./-]/g, '_').slice(0, 120);
  return cleaned || MAIN_SESSION_KEY;
}

export function defaultSessionTitle(sessionKey) {
  if (sessionKey === MAIN_SESSION_KEY) return 'Haupt-Session';
  if (sessionKey.startsWith('hub:todo:')) return `Todo #${sessionKey.slice('hub:todo:'.length)}`;
  if (sessionKey.startsWith('hub:project:')) return `Projekt #${sessionKey.slice('hub:project:'.length)}`;
  if (sessionKey.startsWith('hub:event:')) return `Termin ${sessionKey.slice('hub:event:'.length)}`;
  if (sessionKey.startsWith('hub:heard:')) return `Mitschrift ${sessionKey.slice('hub:heard:'.length)}`;
  if (sessionKey.startsWith('hub:goal:')) return `Ziel #${sessionKey.slice('hub:goal:'.length)}`;
  if (sessionKey.startsWith('hub:report:')) return `Report ${sessionKey.slice('hub:report:'.length)}`;
  return sessionKey;
}

export function inferContextFromKey(sessionKey) {
  const parts = String(sessionKey || '').split(':');
  if (parts[0] === 'hub' && parts.length >= 3) {
    return { contextType: parts[1], contextId: parts.slice(2).join(':') };
  }
  return { contextType: 'main', contextId: '' };
}

export function ensureSession(db, { sessionKey, title, contextType, contextId }) {
  const key = normalizeSessionKey(sessionKey);
  const inferred = inferContextFromKey(key);
  const finalTitle = String(title || '').trim() || defaultSessionTitle(key);
  const finalType = String(contextType || inferred.contextType || '');
  const finalId = String(contextId ?? inferred.contextId ?? '');

  db.prepare(`
    INSERT INTO assistant_sessions (session_key, title, context_type, context_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
    ON CONFLICT(session_key) DO UPDATE SET
      title = CASE WHEN excluded.title != '' AND (assistant_sessions.title = '' OR assistant_sessions.title = ?) THEN excluded.title ELSE assistant_sessions.title END,
      context_type = CASE WHEN excluded.context_type != '' THEN excluded.context_type ELSE assistant_sessions.context_type END,
      context_id = CASE WHEN excluded.context_id != '' THEN excluded.context_id ELSE assistant_sessions.context_id END,
      updated_at = datetime('now')
  `).run(key, finalTitle, finalType, finalId, defaultSessionTitle(key));

  return db.prepare('SELECT * FROM assistant_sessions WHERE session_key = ?').get(key);
}

export function listSessions(db, limit = 30) {
  const cap = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const rows = db.prepare(`
    SELECT
      s.session_key,
      s.title,
      s.context_type,
      s.context_id,
      s.created_at,
      s.updated_at,
      (SELECT COUNT(*) FROM assistant_messages m WHERE m.session_key = s.session_key) AS message_count,
      (SELECT content FROM assistant_messages m WHERE m.session_key = s.session_key ORDER BY m.id DESC LIMIT 1) AS last_message
    FROM assistant_sessions s
    ORDER BY
      CASE WHEN s.session_key = ? THEN 0 ELSE 1 END,
      s.updated_at DESC
    LIMIT ?
  `).all(MAIN_SESSION_KEY, cap);

  if (!rows.some(r => r.session_key === MAIN_SESSION_KEY)) {
    rows.unshift({
      session_key: MAIN_SESSION_KEY,
      title: 'Haupt-Session',
      context_type: 'main',
      context_id: '',
      created_at: null,
      updated_at: null,
      message_count: 0,
      last_message: '',
    });
  }

  return rows.map(r => ({
    ...r,
    title: r.title || defaultSessionTitle(r.session_key),
    last_message: String(r.last_message || '').replace(/\s+/g, ' ').trim().slice(0, 140),
  }));
}

export function getSessionMessages(db, sessionKey, limit = 100) {
  const key = normalizeSessionKey(sessionKey);
  const cap = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const rows = db.prepare(`
    SELECT id, session_key, role, content, status, meta, created_at
    FROM assistant_messages
    WHERE session_key = ?
    ORDER BY id DESC
    LIMIT ?
  `).all(key, cap).reverse();

  return rows.map(r => {
    let meta = {};
    try { meta = r.meta ? JSON.parse(r.meta) : {}; } catch {}
    return {
      id: r.id,
      session_key: r.session_key,
      role: r.role,
      content: r.content,
      status: r.status,
      meta,
      created_at: r.created_at,
    };
  });
}

export function saveMessage(db, { sessionKey, role, content, status = 'sent', meta = {} }) {
  const key = normalizeSessionKey(sessionKey);
  const info = db.prepare(`
    INSERT INTO assistant_messages (session_key, role, content, status, meta, created_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
  `).run(key, role, String(content || ''), status, JSON.stringify(meta || {}));

  db.prepare("UPDATE assistant_sessions SET updated_at = datetime('now') WHERE session_key = ?").run(key);
  return info.lastInsertRowid;
}

export function updateMessage(db, id, { status, content, meta }) {
  const sets = [];
  const vals = [];
  if (status !== undefined) { sets.push('status = ?'); vals.push(status); }
  if (content !== undefined) { sets.push('content = ?'); vals.push(String(content)); }
  if (meta !== undefined) { sets.push('meta = ?'); vals.push(JSON.stringify(meta || {})); }
  if (!sets.length) return;
  vals.push(id);
  db.prepare(`UPDATE assistant_messages SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
}

export function deleteSession(db, sessionKey) {
  const key = normalizeSessionKey(sessionKey);
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM assistant_messages WHERE session_key = ?').run(key);
    if (key !== MAIN_SESSION_KEY) {
      db.prepare('DELETE FROM assistant_sessions WHERE session_key = ?').run(key);
    } else {
      db.prepare("UPDATE assistant_sessions SET updated_at = datetime('now') WHERE session_key = ?").run(key);
    }
  });
  tx();
  return true;
}

const TOOL_LABELS = {
  calendar: 'schaut im Kalender nach…',
  vault_search: 'durchsucht Notizen…',
  session_search: 'durchsucht frühere Gespräche…',
  web_search: 'sucht im Netz…',
  read_file: 'liest Datei…',
  terminal: 'führt Befehl aus…',
  hub_api: 'fragt Hub-Daten ab…',
};

export function formatToolProgress(ev) {
  if (!ev || typeof ev !== 'object') return 'arbeitet…';
  const label = String(ev.label || ev.message || ev.text || '').trim();
  const tool = String(ev.tool || ev.name || '').trim();
  if (label) return label;
  if (tool && TOOL_LABELS[tool]) return TOOL_LABELS[tool];
  if (tool) return `nutzt ${tool}…`;
  return 'arbeitet…';
}

export function buildAskContext(ctx) {
  const type = String(ctx?.type || 'item');
  const id = String(ctx?.id ?? '').trim() || 'item';
  const typeLabelMap = {
    todo: 'Todo',
    project: 'Projekt',
    event: 'Termin',
    heard: 'Mitschrift',
    goal: 'Ziel',
    report: 'Report',
  };
  const typeLabel = typeLabelMap[type] || type;
  const sessionKey = normalizeSessionKey(`hub:${type}:${id}`);
  const title = String(ctx?.title || '').trim() || `${typeLabel} ${id}`;

  const lines = [
    `Kontext (${typeLabel}):`,
    `- Typ: ${typeLabel}`,
    `- ID: ${id}`,
    `- Titel: ${title}`,
  ];
  if (ctx?.project) lines.push(`- Projekt: ${ctx.project}`);
  if (ctx?.source) lines.push(`- Quelle: ${ctx.source}`);
  if (ctx?.author) lines.push(`- Autor: ${ctx.author}`);
  if (ctx?.date) lines.push(`- Datum: ${ctx.date}`);
  if (ctx?.status) lines.push(`- Status: ${ctx.status}`);
  if (ctx?.priority) lines.push(`- Priorität: ${ctx.priority}`);
  if (ctx?.due) lines.push(`- Fälligkeit: ${ctx.due}`);
  if (ctx?.when) lines.push(`- Zeitraum: ${ctx.when}`);
  if (ctx?.location) lines.push(`- Ort: ${ctx.location}`);
  if (ctx?.summary) lines.push(`- Kurzfassung: ${ctx.summary}`);
  if (ctx?.description) lines.push(`- Beschreibung: ${ctx.description}`);
  if (ctx?.notes) lines.push(`- Notizen: ${ctx.notes}`);
  if (ctx?.extra) lines.push(`- Details: ${ctx.extra}`);

  lines.push('');
  lines.push('Was ist hier gemeint und was wäre der nächste Schritt?');

  return {
    sessionKey,
    sessionTitle: `${typeLabel}: ${title}`.slice(0, 80),
    contextType: type,
    contextId: id,
    prompt: lines.join('\n'),
  };
}
