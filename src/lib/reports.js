import { getHubBase, getSiteConfig } from '@/lib/siteConfig';

// Fetch and cache ${HUB_BASE}/reports.json for 60 seconds.
const CACHE_TTL_MS = 60 * 1000;
const REPORT_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;

let cache = { key: null, fetchedAt: 0, data: null };

const str = (v, fallback = '') => (typeof v === 'string' ? v : fallback);

export function isValidReportId(id) {
  return typeof id === 'string' && REPORT_ID_RE.test(id);
}

function sanitizeReport(r) {
  if (!r || typeof r !== 'object') return null;
  const id = str(r.id).trim();
  if (!id) return null;
  return {
    id,
    source: str(r.source, 'unknown'),
    label: str(r.label, str(r.source, 'Report')),
    author: str(r.author, ''),
    title: str(r.title, id),
    date: str(r.date, ''),
    mtime: str(r.mtime, ''),
    summary: str(r.summary, ''),
    markdown: str(r.markdown, ''),
  };
}

function sanitizeFeed(raw) {
  const reports = (Array.isArray(raw?.reports) ? raw.reports : [])
    .map(sanitizeReport)
    .filter(Boolean);

  const sources = (Array.isArray(raw?.sources) ? raw.sources : [])
    .filter(s => s && typeof s === 'object' && typeof s.id === 'string' && s.id.trim())
    .map(s => ({
      id: s.id.trim(),
      label: str(s.label, s.id.trim()),
      author: str(s.author, ''),
    }));

  return {
    generated: str(raw?.generated, null),
    sources,
    reports,
  };
}

export async function fetchReportsFeed({ bypassCache = false } = {}) {
  const hubBase = getHubBase();
  const file = getSiteConfig().reports?.file || 'reports.json';

  if (!hubBase) {
    const err = new Error('Reports-Feed nicht konfiguriert (HUB_BASE fehlt)');
    err.status = 502;
    throw err;
  }

  const cacheKey = `${hubBase}/${file}`;
  const now = Date.now();
  if (!bypassCache && cache.data && cache.key === cacheKey && now - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.data;
  }

  let res;
  try {
    res = await fetch(`${cacheKey}?t=${now}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    const err = new Error(`${file} nicht erreichbar: ${e?.message || e}`);
    err.status = 502;
    throw err;
  }

  if (!res.ok) {
    const err = new Error(`${file}: HTTP ${res.status}`);
    err.status = 502;
    throw err;
  }

  let raw;
  try {
    raw = await res.json();
  } catch {
    const err = new Error(`${file}: ungültiges JSON`);
    err.status = 502;
    throw err;
  }

  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.reports)) {
    const err = new Error(`${file}: ungültiges Format (reports-Array fehlt)`);
    err.status = 502;
    throw err;
  }

  const data = sanitizeFeed(raw);
  cache = { key: cacheKey, fetchedAt: now, data };
  return data;
}

export function getReadMap(db) {
  const rows = db.prepare('SELECT report_id, read_at FROM report_reads').all();
  const map = new Map();
  for (const row of rows) {
    map.set(row.report_id, row.read_at || null);
  }
  return map;
}

export function getReadState(db, reportId) {
  const row = db.prepare('SELECT report_id, read_at FROM report_reads WHERE report_id = ?').get(reportId);
  return row ? { read: true, read_at: row.read_at || null } : { read: false, read_at: null };
}

export function markReportRead(db, reportId) {
  db.prepare(`
    INSERT INTO report_reads (report_id, read_at)
    VALUES (?, datetime('now'))
    ON CONFLICT(report_id) DO UPDATE SET read_at = datetime('now')
  `).run(reportId);
  const row = db.prepare('SELECT report_id, read_at FROM report_reads WHERE report_id = ?').get(reportId);
  return { report_id: reportId, read: true, read_at: row?.read_at || null };
}

export function markReportUnread(db, reportId) {
  db.prepare('DELETE FROM report_reads WHERE report_id = ?').run(reportId);
  return { report_id: reportId, read: false, read_at: null };
}

export function buildSourceCounts(declaredSources, reports) {
  const map = new Map();
  for (const s of declaredSources || []) {
    map.set(s.id, {
      id: s.id,
      label: s.label || s.id,
      author: s.author || '',
      count: 0,
      unread_count: 0,
    });
  }
  for (const r of reports) {
    if (!map.has(r.source)) {
      map.set(r.source, {
        id: r.source,
        label: r.label || r.source,
        author: r.author || '',
        count: 0,
        unread_count: 0,
      });
    }
    const entry = map.get(r.source);
    entry.count += 1;
    if (!r.read) entry.unread_count += 1;
  }
  return Array.from(map.values());
}
