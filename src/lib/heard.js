import crypto from 'crypto';

export const MAX_HEARD_BYTES = 5 * 1024 * 1024; // 5 MB

export function isValidDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

// Optionaler Schutz via Env HEARD_TOKEN (nur wenn gesetzt und nicht leer)
export function checkHeardAuth(request) {
  const token = process.env.HEARD_TOKEN;
  if (!token) return true;
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const got = Buffer.from(auth.slice(7), 'utf8');
  const expected = Buffer.from(token, 'utf8');
  if (got.length !== expected.length) return false;
  return crypto.timingSafeEqual(got, expected);
}

export function validateHeardDay(body, pathDay) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'Body muss ein JSON-Objekt sein';
  }
  if (typeof body.day !== 'string' || !isValidDay(body.day)) {
    return 'Feld "day" muss YYYY-MM-DD sein';
  }
  if (body.day !== pathDay) {
    return `Feld "day" (${body.day}) stimmt nicht mit dem Pfad (${pathDay}) überein`;
  }
  if (!Array.isArray(body.lines)) {
    return 'Feld "lines" muss ein Array sein';
  }
  if (!Array.isArray(body.digests)) {
    return 'Feld "digests" muss ein Array sein';
  }
  if (
    body.digestedUpTo !== undefined &&
    body.digestedUpTo !== null &&
    (typeof body.digestedUpTo !== 'number' || !Number.isFinite(body.digestedUpTo))
  ) {
    return 'Feld "digestedUpTo" muss eine Zahl (epoch ms) sein';
  }

  for (let i = 0; i < body.lines.length; i++) {
    const l = body.lines[i];
    if (!l || typeof l !== 'object' || Array.isArray(l)) {
      return `lines[${i}] muss ein Objekt sein`;
    }
    if (typeof l.text !== 'string') {
      return `lines[${i}].text muss ein String sein`;
    }
    if (typeof l.start !== 'number' || !Number.isFinite(l.start)) {
      return `lines[${i}].start muss eine Zahl (epoch ms) sein`;
    }
    if (l.end !== undefined && (typeof l.end !== 'number' || !Number.isFinite(l.end))) {
      return `lines[${i}].end muss eine Zahl (epoch ms) sein`;
    }
  }

  for (let i = 0; i < body.digests.length; i++) {
    const d = body.digests[i];
    if (!d || typeof d !== 'object' || Array.isArray(d)) {
      return `digests[${i}] muss ein Objekt sein`;
    }
    if (typeof d.title !== 'string') {
      return `digests[${i}].title muss ein String sein`;
    }
    if (typeof d.from !== 'number' || !Number.isFinite(d.from)) {
      return `digests[${i}].from muss eine Zahl (epoch ms) sein`;
    }
    if (typeof d.to !== 'number' || !Number.isFinite(d.to)) {
      return `digests[${i}].to muss eine Zahl (epoch ms) sein`;
    }
    if (d.points !== undefined && (!Array.isArray(d.points) || !d.points.every(p => typeof p === 'string'))) {
      return `digests[${i}].points muss ein String-Array sein`;
    }
    if (d.actions !== undefined && (!Array.isArray(d.actions) || !d.actions.every(a => typeof a === 'string'))) {
      return `digests[${i}].actions muss ein String-Array sein`;
    }
  }

  return null;
}

export function upsertHeardDay(db, payload) {
  const { day, lines, digests } = payload;

  let firstMs = null;
  let lastMs = null;
  const consider = ts => {
    if (typeof ts !== 'number' || !Number.isFinite(ts)) return;
    if (firstMs === null || ts < firstMs) firstMs = ts;
    if (lastMs === null || ts > lastMs) lastMs = ts;
  };
  for (const l of lines) {
    consider(l.start);
    consider(typeof l.end === 'number' ? l.end : l.start);
  }
  if (firstMs === null) {
    for (const d of digests) {
      consider(d.from);
      consider(d.to);
    }
  }

  const serialized = JSON.stringify(payload);

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO heard_days (day, json, line_count, digest_count, first_ms, last_ms, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(day) DO UPDATE SET
        json = excluded.json,
        line_count = excluded.line_count,
        digest_count = excluded.digest_count,
        first_ms = excluded.first_ms,
        last_ms = excluded.last_ms,
        updated_at = datetime('now')
    `).run(day, serialized, lines.length, digests.length, firstMs, lastMs);

    db.prepare('DELETE FROM heard_entries WHERE day = ?').run(day);

    const ins = db.prepare(`
      INSERT INTO heard_entries (day, entry_type, entry_id, ts_ms, end_ms, title, body)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const entryId = l.id != null ? String(l.id) : `line-${i}`;
      ins.run(day, 'line', entryId, l.start, l.end ?? l.start, '', l.text);
    }

    for (let i = 0; i < digests.length; i++) {
      const d = digests[i];
      const entryId = d.id != null ? String(d.id) : `digest-${i}`;
      const bodyParts = [
        ...(Array.isArray(d.points) ? d.points : []),
        ...(Array.isArray(d.actions) ? d.actions : []),
      ];
      ins.run(day, 'digest', entryId, d.from, d.to, d.title || '', bodyParts.join('\n'));
    }
  });

  tx();

  return { day, lines: lines.length, digests: digests.length };
}

export function listHeardDays(db) {
  const days = db.prepare(`
    SELECT day, line_count, digest_count, first_ms, last_ms, updated_at
    FROM heard_days
    ORDER BY day DESC
  `).all();

  const digestRows = db.prepare(`
    SELECT day, title
    FROM heard_entries
    WHERE entry_type = 'digest'
    ORDER BY ts_ms ASC, id ASC
  `).all();

  const titlesByDay = new Map();
  for (const r of digestRows) {
    if (!titlesByDay.has(r.day)) titlesByDay.set(r.day, []);
    if (r.title) titlesByDay.get(r.day).push(r.title);
  }

  return days.map(d => ({
    ...d,
    digest_titles: titlesByDay.get(d.day) || [],
  }));
}

export function getHeardDay(db, day) {
  const row = db.prepare('SELECT json FROM heard_days WHERE day = ?').get(day);
  if (!row) return null;
  return JSON.parse(row.json);
}

export function deleteHeardDay(db, day) {
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM heard_entries WHERE day = ?').run(day);
    const res = db.prepare('DELETE FROM heard_days WHERE day = ?').run(day);
    return res.changes > 0;
  });
  return tx();
}

function buildSnippet(text, query, maxLen = 160) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const lower = clean.toLowerCase();
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  let pos = -1;
  for (const t of terms) {
    const idx = lower.indexOf(t);
    if (idx !== -1 && (pos === -1 || idx < pos)) pos = idx;
  }
  if (pos === -1) return clean.slice(0, maxLen - 1) + '…';
  const start = Math.max(0, pos - 40);
  const end = Math.min(clean.length, start + maxLen);
  return (start > 0 ? '…' : '') + clean.slice(start, end) + (end < clean.length ? '…' : '');
}

function buildFtsQuery(q) {
  const tokens = q
    .trim()
    .split(/\s+/)
    .map(t => t.replace(/["'*^()]/g, '').trim())
    .filter(Boolean);
  if (!tokens.length) return null;
  return tokens.map(t => `"${t}"*`).join(' ');
}

export function searchHeard(db, rawQuery, limit = 50) {
  const q = String(rawQuery || '').trim();
  if (!q) return [];
  const cap = Math.min(Math.max(Number(limit) || 50, 1), 200);

  const seen = new Set();
  const results = [];
  const pushRow = r => {
    const key = `${r.day}|${r.entry_type}|${r.entry_id}`;
    if (seen.has(key)) return;
    seen.add(key);
    const combined = r.entry_type === 'digest'
      ? [r.title, r.body].filter(Boolean).join(' — ')
      : r.body;
    results.push({
      day: r.day,
      type: r.entry_type,
      id: r.entry_id,
      ts: r.ts_ms,
      end: r.end_ms,
      title: r.title || null,
      snippet: buildSnippet(combined, q),
    });
  };

  const ftsQuery = buildFtsQuery(q);
  if (ftsQuery) {
    try {
      const ftsRows = db.prepare(`
        SELECT e.day, e.entry_type, e.entry_id, e.ts_ms, e.end_ms, e.title, e.body
        FROM heard_fts
        JOIN heard_entries e ON e.id = heard_fts.rowid
        WHERE heard_fts MATCH ?
        ORDER BY e.day DESC, e.ts_ms DESC
        LIMIT ?
      `).all(ftsQuery, cap);
      ftsRows.forEach(pushRow);
    } catch {
      // Fall through to LIKE if FTS5 rejects a query syntax edge case
    }
  }

  // Substring fallback (e.g., mid-word German compounds like "arzt" in "Zahnarzt")
  if (results.length < cap) {
    const like = `%${q.replace(/[%_\\]/g, m => '\\' + m)}%`;
    const likeRows = db.prepare(`
      SELECT day, entry_type, entry_id, ts_ms, end_ms, title, body
      FROM heard_entries
      WHERE title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\'
      ORDER BY day DESC, ts_ms DESC
      LIMIT ?
    `).all(like, like, cap);
    likeRows.forEach(pushRow);
  }

  return results.slice(0, cap);
}
