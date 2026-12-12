import crypto from 'crypto';
import { getCollectConfig } from '@/lib/siteConfig';

export const MAX_COLLECT_BYTES = 5 * 1024 * 1024; // 5 MB
export const COLLECT_TZ = 'Europe/Berlin';

export function isValidDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function todayBerlin(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: COLLECT_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = t => parts.find(p => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// Computes exact UTC epoch ms range [startMs, endMs] for YYYY-MM-DD in Europe/Berlin
export function dayBoundsBerlin(day) {
  const [y, m, d] = day.split('-').map(Number);
  const tzOffsetMs = (utcMs) => {
    const dt = new Date(utcMs);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: COLLECT_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(dt);
    const get = t => Number(parts.find(p => p.type === t)?.value || 0);
    const hour = get('hour') === 24 ? 0 : get('hour');
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), hour, get('minute'), get('second'));
    return asUtc - utcMs;
  };

  const toUtcStart = (year, month, dayNum) => {
    const guess = Date.UTC(year, month - 1, dayNum, 0, 0, 0);
    const off1 = tzOffsetMs(guess);
    const candidate = guess - off1;
    const off2 = tzOffsetMs(candidate);
    return guess - off2;
  };

  const startMs = toUtcStart(y, m, d);
  const nextDate = new Date(Date.UTC(y, m - 1, d + 1));
  const nextStart = toUtcStart(
    nextDate.getUTCFullYear(),
    nextDate.getUTCMonth() + 1,
    nextDate.getUTCDate()
  );
  return { startMs, endMs: nextStart - 1 };
}

export function parseTsParam(raw, isEnd = false) {
  if (raw === null || raw === undefined || raw === '') return null;
  const s = String(raw).trim();
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    // Accept epoch seconds (< 1e11) or epoch ms
    return n < 1e11 ? Math.round(n * 1000) : Math.round(n);
  }
  if (isValidDay(s)) {
    const bounds = dayBoundsBerlin(s);
    return isEnd ? bounds.endMs : bounds.startMs;
  }
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeTsMs(val) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val > 0 && val < 1e11 ? Math.round(val * 1000) : Math.round(val);
  }
  if (typeof val === 'string' && val.trim()) {
    if (/^\d+(\.\d+)?$/.test(val.trim())) {
      const n = Number(val.trim());
      if (Number.isFinite(n)) return n > 0 && n < 1e11 ? Math.round(n * 1000) : Math.round(n);
    }
    const p = Date.parse(val);
    if (Number.isFinite(p)) return p;
  }
  return null;
}

export function checkCollectAuth(request) {
  const token = process.env.COLLECT_TOKEN;
  if (!token) return true;
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const got = Buffer.from(auth.slice(7), 'utf8');
  const expected = Buffer.from(token, 'utf8');
  if (got.length !== expected.length) return false;
  return crypto.timingSafeEqual(got, expected);
}

export async function readJsonWithLimit(request) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_COLLECT_BYTES) {
    return { error: 'Payload zu groß (max. 5 MB)', status: 413 };
  }
  let raw;
  try {
    raw = await request.text();
  } catch {
    return { error: 'Request-Body konnte nicht gelesen werden', status: 400 };
  }
  if (Buffer.byteLength(raw, 'utf8') > MAX_COLLECT_BYTES) {
    return { error: 'Payload zu groß (max. 5 MB)', status: 413 };
  }
  try {
    const body = JSON.parse(raw);
    return { body };
  } catch {
    return { error: 'Ungültiges JSON', status: 400 };
  }
}

export function extractDomain(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    const withProto = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s) ? s : `https://${s}`;
    const u = new URL(withProto);
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    const m = s.match(/^([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    return m ? m[1].toLowerCase().replace(/^www\./, '') : '';
  }
}

export function touchSync(db, device, kind, lastTs, count) {
  const dev = String(device || 'unknown').trim() || 'unknown';
  db.prepare(`
    INSERT INTO collect_sync (device, kind, last_sync_at, last_ts, last_count)
    VALUES (?, ?, datetime('now'), ?, ?)
    ON CONFLICT(device, kind) DO UPDATE SET
      last_sync_at = datetime('now'),
      last_ts = CASE
        WHEN excluded.last_ts IS NOT NULL AND (collect_sync.last_ts IS NULL OR excluded.last_ts >= collect_sync.last_ts)
        THEN excluded.last_ts
        ELSE collect_sync.last_ts
      END,
      last_count = excluded.last_count
  `).run(dev, kind, lastTs ?? null, count ?? 0);
}

export function pruneCollectRetention(db) {
  const { retentionDays } = getCollectConfig();
  if (!retentionDays || retentionDays <= 0) return;
  const cutoffMs = Date.now() - retentionDays * 86400000;
  const cutoffDay = todayBerlin(new Date(cutoffMs));
  db.prepare('DELETE FROM collect_locations WHERE ts < ?').run(cutoffMs);
  db.prepare('DELETE FROM collect_urls WHERE ts < ?').run(cutoffMs);
  db.prepare('DELETE FROM collect_activity WHERE ts < ?').run(cutoffMs);
  db.prepare('DELETE FROM collect_usage WHERE day < ?').run(cutoffDay);
}

// --- Locations ---
export function validateLocationPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'Body muss ein JSON-Objekt sein';
  }
  if (!Array.isArray(body.points)) {
    return 'Feld "points" muss ein Array sein';
  }
  for (let i = 0; i < body.points.length; i++) {
    const p = body.points[i];
    if (!p || typeof p !== 'object' || Array.isArray(p)) return `points[${i}] muss ein Objekt sein`;
    if (normalizeTsMs(p.ts) === null) return `points[${i}].ts muss ein gültiger Zeitstempel sein`;
    if (typeof p.lat !== 'number' || !Number.isFinite(p.lat) || p.lat < -90 || p.lat > 90) {
      return `points[${i}].lat muss zwischen -90 und 90 liegen`;
    }
    if (typeof p.lon !== 'number' || !Number.isFinite(p.lon) || p.lon < -180 || p.lon > 180) {
      return `points[${i}].lon muss zwischen -180 und 180 liegen`;
    }
    if (p.acc !== undefined && p.acc !== null && (typeof p.acc !== 'number' || !Number.isFinite(p.acc) || p.acc < 0)) {
      return `points[${i}].acc muss eine positive Zahl sein`;
    }
    if (p.alt !== undefined && p.alt !== null && (typeof p.alt !== 'number' || !Number.isFinite(p.alt))) {
      return `points[${i}].alt muss eine Zahl sein`;
    }
    if (p.speed !== undefined && p.speed !== null && (typeof p.speed !== 'number' || !Number.isFinite(p.speed))) {
      return `points[${i}].speed muss eine Zahl sein`;
    }
    if (p.src !== undefined && typeof p.src !== 'string') {
      return `points[${i}].src muss ein String sein`;
    }
  }
  return null;
}

export function storeLocations(db, points) {
  const stmt = db.prepare(`
    INSERT INTO collect_locations (ts, lat, lon, acc, alt, speed, src)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(ts, src) DO UPDATE SET
      lat = excluded.lat,
      lon = excluded.lon,
      acc = excluded.acc,
      alt = excluded.alt,
      speed = excluded.speed
  `);

  const bySrc = new Map();
  let stored = 0;

  const tx = db.transaction(() => {
    for (const p of points) {
      const ts = normalizeTsMs(p.ts);
      const src = String(p.src || 'unknown').trim() || 'unknown';
      stmt.run(ts, p.lat, p.lon, p.acc ?? null, p.alt ?? null, p.speed ?? null, src);
      stored++;
      const prev = bySrc.get(src) || { maxTs: null, count: 0 };
      prev.count++;
      if (prev.maxTs === null || ts > prev.maxTs) prev.maxTs = ts;
      bySrc.set(src, prev);
    }
    for (const [src, info] of bySrc.entries()) {
      touchSync(db, src, 'location', info.maxTs, info.count);
    }
    pruneCollectRetention(db);
  });

  tx();
  return { stored, received: points.length };
}

export function queryLocations(db, { from, to, src, limit = 5000 }) {
  const conds = [];
  const vals = [];
  if (from !== null && from !== undefined) { conds.push('ts >= ?'); vals.push(from); }
  if (to !== null && to !== undefined) { conds.push('ts <= ?'); vals.push(to); }
  if (src) { conds.push('src = ?'); vals.push(src); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const cap = Math.min(Math.max(Number(limit) || 5000, 1), 20000);
  vals.push(cap);
  return db.prepare(`
    SELECT ts, lat, lon, acc, alt, speed, src
    FROM collect_locations
    ${where}
    ORDER BY ts ASC
    LIMIT ?
  `).all(...vals);
}

export function getLatestLocation(db, src = null) {
  const latest = src
    ? db.prepare('SELECT ts, lat, lon, acc, alt, speed, src FROM collect_locations WHERE src = ? ORDER BY ts DESC LIMIT 1').get(src)
    : db.prepare('SELECT ts, lat, lon, acc, alt, speed, src FROM collect_locations ORDER BY ts DESC LIMIT 1').get();

  const bySource = db.prepare(`
    SELECT l.ts, l.lat, l.lon, l.acc, l.alt, l.speed, l.src
    FROM collect_locations l
    JOIN (
      SELECT src, MAX(ts) AS max_ts FROM collect_locations GROUP BY src
    ) m ON l.src = m.src AND l.ts = m.max_ts
    ORDER BY l.ts DESC
  `).all();

  return { point: latest || null, by_source: bySource };
}

// --- App Usage (Mobile) ---
export function validateUsagePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'Body muss ein JSON-Objekt sein';
  }
  if (!isValidDay(body.day)) return 'Feld "day" muss YYYY-MM-DD sein';
  if (typeof body.device !== 'string' || !body.device.trim()) return 'Feld "device" ist erforderlich';
  if (!Array.isArray(body.apps)) return 'Feld "apps" muss ein Array sein';
  for (let i = 0; i < body.apps.length; i++) {
    const a = body.apps[i];
    if (!a || typeof a !== 'object' || Array.isArray(a)) return `apps[${i}] muss ein Objekt sein`;
    if (typeof a.pkg !== 'string' || !a.pkg.trim()) return `apps[${i}].pkg ist erforderlich`;
    if (a.label !== undefined && typeof a.label !== 'string') return `apps[${i}].label muss ein String sein`;
    if (typeof a.ms !== 'number' || !Number.isFinite(a.ms) || a.ms < 0) return `apps[${i}].ms muss >= 0 sein`;
    if (a.launches !== undefined && (typeof a.launches !== 'number' || !Number.isFinite(a.launches) || a.launches < 0)) {
      return `apps[${i}].launches muss >= 0 sein`;
    }
  }
  return null;
}

export function replaceUsageDay(db, { day, device, apps }) {
  const dev = device.trim();
  const ins = db.prepare(`
    INSERT INTO collect_usage (day, device, pkg, label, ms, launches, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(day, device, pkg) DO UPDATE SET
      label = excluded.label,
      ms = excluded.ms,
      launches = excluded.launches,
      updated_at = datetime('now')
  `);

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM collect_usage WHERE day = ? AND device = ?').run(day, dev);
    for (const a of apps) {
      ins.run(day, dev, a.pkg.trim(), (a.label || a.pkg).trim(), Math.round(a.ms), Math.round(a.launches || 0));
    }
    const bounds = dayBoundsBerlin(day);
    touchSync(db, dev, 'usage', bounds.endMs, apps.length);
    pruneCollectRetention(db);
  });

  tx();
  return { day, device: dev, apps: apps.length };
}

// --- URLs ---
export function validateUrlsPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'Body muss ein JSON-Objekt sein';
  }
  if (!Array.isArray(body.entries)) return 'Feld "entries" muss ein Array sein';
  for (let i = 0; i < body.entries.length; i++) {
    const e = body.entries[i];
    if (!e || typeof e !== 'object' || Array.isArray(e)) return `entries[${i}] muss ein Objekt sein`;
    if (normalizeTsMs(e.ts) === null) return `entries[${i}].ts muss ein gültiger Zeitstempel sein`;
    if (typeof e.url !== 'string' || !e.url.trim()) return `entries[${i}].url ist erforderlich`;
    if (e.title !== undefined && typeof e.title !== 'string') return `entries[${i}].title muss ein String sein`;
    if (e.app !== undefined && typeof e.app !== 'string') return `entries[${i}].app muss ein String sein`;
    if (e.device !== undefined && typeof e.device !== 'string') return `entries[${i}].device muss ein String sein`;
  }
  return null;
}

export function storeUrls(db, entries) {
  const stmt = db.prepare(`
    INSERT INTO collect_urls (ts, url, domain, title, app, device)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(ts, url, device) DO UPDATE SET
      domain = excluded.domain,
      title = CASE WHEN excluded.title != '' THEN excluded.title ELSE collect_urls.title END,
      app = CASE WHEN excluded.app != '' THEN excluded.app ELSE collect_urls.app END
  `);

  const byDev = new Map();
  let stored = 0;

  const tx = db.transaction(() => {
    for (const e of entries) {
      const ts = normalizeTsMs(e.ts);
      const url = e.url.trim();
      const domain = extractDomain(url);
      const dev = String(e.device || 'unknown').trim() || 'unknown';
      stmt.run(ts, url, domain, (e.title || '').trim(), (e.app || '').trim(), dev);
      stored++;
      const prev = byDev.get(dev) || { maxTs: null, count: 0 };
      prev.count++;
      if (prev.maxTs === null || ts > prev.maxTs) prev.maxTs = ts;
      byDev.set(dev, prev);
    }
    for (const [dev, info] of byDev.entries()) {
      touchSync(db, dev, 'urls', info.maxTs, info.count);
    }
    pruneCollectRetention(db);
  });

  tx();
  return { stored, received: entries.length };
}

// --- Activity (PC, ActivityWatch-like) ---
export function validateActivityPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'Body muss ein JSON-Objekt sein';
  }
  if (typeof body.device !== 'string' || !body.device.trim()) return 'Feld "device" ist erforderlich';
  if (!Array.isArray(body.events)) return 'Feld "events" muss ein Array sein';
  for (let i = 0; i < body.events.length; i++) {
    const ev = body.events[i];
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return `events[${i}] muss ein Objekt sein`;
    if (normalizeTsMs(ev.ts) === null) return `events[${i}].ts muss ein gültiger Zeitstempel sein`;
    if (typeof ev.duration !== 'number' || !Number.isFinite(ev.duration) || ev.duration < 0) {
      return `events[${i}].duration muss eine Zahl >= 0 (Sekunden) sein`;
    }
    if (typeof ev.app !== 'string' || !ev.app.trim()) return `events[${i}].app ist erforderlich`;
    if (ev.title !== undefined && typeof ev.title !== 'string') return `events[${i}].title muss ein String sein`;
    if (ev.url !== undefined && ev.url !== null && typeof ev.url !== 'string') return `events[${i}].url muss ein String sein`;
  }
  return null;
}

export function storeActivity(db, { device, events }) {
  const dev = device.trim();
  const stmt = db.prepare(`
    INSERT INTO collect_activity (device, ts, duration, app, title, url, domain)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(device, ts, app) DO UPDATE SET
      duration = excluded.duration,
      title = excluded.title,
      url = excluded.url,
      domain = excluded.domain
  `);

  let maxTs = null;
  let stored = 0;

  const tx = db.transaction(() => {
    for (const ev of events) {
      const ts = normalizeTsMs(ev.ts);
      const url = (ev.url || '').trim();
      const domain = url ? extractDomain(url) : '';
      stmt.run(dev, ts, ev.duration, ev.app.trim(), (ev.title || '').trim(), url, domain);
      stored++;
      if (maxTs === null || ts > maxTs) maxTs = ts;
    }
    touchSync(db, dev, 'activity', maxTs, events.length);
    pruneCollectRetention(db);
  });

  tx();
  return { device: dev, stored, received: events.length };
}

// --- Geo Clustering & Summary ---
function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function matchConfiguredPlace(lat, lon, places) {
  for (const pl of places || []) {
    if (typeof pl?.lat !== 'number' || typeof pl?.lon !== 'number') continue;
    const radius = Number(pl.radiusM || pl.radius || 150);
    if (haversineMeters(lat, lon, pl.lat, pl.lon) <= radius) {
      return String(pl.name || '').trim();
    }
  }
  return '';
}

export function clusterLocations(points, radiusMeters = 150, configuredPlaces = []) {
  if (!Array.isArray(points) || points.length === 0) return [];
  const sorted = [...points].sort((a, b) => a.ts - b.ts);
  const clusters = [];

  for (const p of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && haversineMeters(last.lat, last.lon, p.lat, p.lon) <= radiusMeters) {
      const n = last.count + 1;
      last.lat = (last.lat * last.count + p.lat) / n;
      last.lon = (last.lon * last.count + p.lon) / n;
      last.count = n;
      last.end_ts = p.ts;
      last.duration_ms = Math.max(0, last.end_ts - last.start_ts);
      if (typeof p.acc === 'number') {
        last._accSum += p.acc;
        last._accCount++;
        last.avg_acc = Math.round(last._accSum / last._accCount);
      }
      if (p.src && !last.sources.includes(p.src)) last.sources.push(p.src);
    } else {
      clusters.push({
        start_ts: p.ts,
        end_ts: p.ts,
        duration_ms: 0,
        lat: p.lat,
        lon: p.lon,
        count: 1,
        avg_acc: typeof p.acc === 'number' ? Math.round(p.acc) : null,
        _accSum: typeof p.acc === 'number' ? p.acc : 0,
        _accCount: typeof p.acc === 'number' ? 1 : 0,
        sources: p.src ? [p.src] : [],
      });
    }
  }

  return clusters.map((c, idx) => {
    const lat = Number(c.lat.toFixed(5));
    const lon = Number(c.lon.toFixed(5));
    const named = matchConfiguredPlace(lat, lon, configuredPlaces);
    return {
      index: idx + 1,
      label: named || `${lat.toFixed(3)}, ${lon.toFixed(3)}`,
      named: Boolean(named),
      lat,
      lon,
      start_ts: c.start_ts,
      end_ts: c.end_ts,
      duration_ms: c.duration_ms,
      count: c.count,
      avg_acc: c.avg_acc,
      sources: c.sources,
    };
  });
}

export function getCollectSummary(db, day) {
  const targetDay = day && isValidDay(day) ? day : todayBerlin();
  const { startMs, endMs } = dayBoundsBerlin(targetDay);
  const { places: configuredPlaces } = getCollectConfig();

  const locPoints = db.prepare(`
    SELECT ts, lat, lon, acc, alt, speed, src
    FROM collect_locations
    WHERE ts >= ? AND ts <= ?
    ORDER BY ts ASC
  `).all(startMs, endMs);

  const places = clusterLocations(locPoints, 150, configuredPlaces);

  const usageRows = db.prepare(`
    SELECT device, pkg, label, ms, launches
    FROM collect_usage
    WHERE day = ?
    ORDER BY ms DESC
  `).all(targetDay);

  const activityRows = db.prepare(`
    SELECT device, ts, duration, app, title, url, domain
    FROM collect_activity
    WHERE ts >= ? AND ts <= ?
    ORDER BY ts ASC
  `).all(startMs, endMs);

  const urlRows = db.prepare(`
    SELECT ts, url, domain, title, app, device
    FROM collect_urls
    WHERE ts >= ? AND ts <= ?
    ORDER BY ts DESC
  `).all(startMs, endMs);

  // Aggregate Top Apps across mobile usage + PC activity
  const appMap = new Map();
  const addApp = ({ key, name, pkg, ms, launches, device, source }) => {
    const k = key.toLowerCase();
    const cur = appMap.get(k) || {
      name,
      pkg: pkg || '',
      ms: 0,
      launches: 0,
      devices: [],
      sources: [],
    };
    cur.ms += Math.round(ms || 0);
    cur.launches += Math.round(launches || 0);
    if (name && (!cur.name || cur.name === cur.pkg)) cur.name = name;
    if (device && !cur.devices.includes(device)) cur.devices.push(device);
    if (source && !cur.sources.includes(source)) cur.sources.push(source);
    appMap.set(k, cur);
  };

  for (const u of usageRows) {
    addApp({
      key: u.pkg || u.label,
      name: u.label || u.pkg,
      pkg: u.pkg,
      ms: u.ms,
      launches: u.launches,
      device: u.device,
      source: 'usage',
    });
  }
  for (const a of activityRows) {
    addApp({
      key: a.app,
      name: a.app,
      pkg: '',
      ms: Math.round((a.duration || 0) * 1000),
      launches: 1,
      device: a.device,
      source: 'activity',
    });
  }

  const topApps = [...appMap.values()]
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 25);

  // Aggregate Top Domains across urls + activity URLs
  const domainMap = new Map();
  const addDomain = ({ domain, durationMs, title, device }) => {
    if (!domain) return;
    const d = domain.toLowerCase();
    const cur = domainMap.get(d) || {
      domain: d,
      visits: 0,
      duration_ms: 0,
      devices: [],
      sample_titles: [],
    };
    cur.visits += 1;
    cur.duration_ms += Math.round(durationMs || 0);
    if (device && !cur.devices.includes(device)) cur.devices.push(device);
    if (title && cur.sample_titles.length < 3 && !cur.sample_titles.includes(title)) {
      cur.sample_titles.push(title);
    }
    domainMap.set(d, cur);
  };

  for (const u of urlRows) {
    addDomain({
      domain: u.domain || extractDomain(u.url),
      durationMs: 0,
      title: u.title,
      device: u.device,
    });
  }
  for (const a of activityRows) {
    if (a.domain || a.url) {
      addDomain({
        domain: a.domain || extractDomain(a.url),
        durationMs: Math.round((a.duration || 0) * 1000),
        title: a.title,
        device: a.device,
      });
    }
  }

  const topDomains = [...domainMap.values()]
    .sort((a, b) => (b.visits - a.visits) || (b.duration_ms - a.duration_ms))
    .slice(0, 25);

  // Device sync states
  const syncRows = db.prepare(`
    SELECT device, kind, last_sync_at, last_ts, last_count
    FROM collect_sync
    ORDER BY device ASC, kind ASC
  `).all();

  const devMap = new Map();
  for (const r of syncRows) {
    const cur = devMap.get(r.device) || {
      device: r.device,
      last_sync_at: r.last_sync_at,
      kinds: {},
    };
    if (r.last_sync_at > cur.last_sync_at) cur.last_sync_at = r.last_sync_at;
    cur.kinds[r.kind] = {
      last_sync_at: r.last_sync_at,
      last_ts: r.last_ts,
      last_count: r.last_count,
    };
    devMap.set(r.device, cur);
  }
  const devices = [...devMap.values()].sort((a, b) => (b.last_sync_at || '').localeCompare(a.last_sync_at || ''));

  const totalAppMs = topApps.reduce((acc, x) => acc + x.ms, 0);

  return {
    day: targetDay,
    range: { start_ms: startMs, end_ms: endMs },
    places,
    point_count: locPoints.length,
    top_apps: topApps,
    total_app_ms: totalAppMs,
    top_domains: topDomains,
    devices,
    counts: {
      locations: locPoints.length,
      usage_apps: usageRows.length,
      urls: urlRows.length,
      activity_events: activityRows.length,
    },
  };
}
