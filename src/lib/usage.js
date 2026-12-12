// Server-side Hub usage tracking storage, Prometheus exposition, and summary queries.
import { getDb } from '@/db/connection';
import { promQuery } from '@/lib/prometheus';
import { KNOWN_AREAS, KNOWN_AREA_MAP } from '@/lib/usage-areas';

const RETENTION_DAYS = 90;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const HUMAN_SRCS = new Set(['lan', 'cloudflare', 'extern']);

let lastCleanupMs = 0;

function sanitizeToken(val, maxLen, fallback = '') {
  const s = String(val ?? '').trim();
  if (!s) return fallback;
  return s.replace(/[\r\n\t]/g, ' ').slice(0, maxLen);
}

function sanitizePath(val) {
  let s = sanitizeToken(val, 120, '/');
  if (!s.startsWith('/')) s = '/' + s;
  // Strip query string / hash so paths stay low-cardinality
  const qIdx = s.search(/[?#]/);
  if (qIdx !== -1) s = s.slice(0, qIdx) || '/';
  return s;
}

export function detectClient(userAgent) {
  const ua = String(userAgent || '');
  if (/Mobile|Android|iPhone|iPad|iPod|Opera Mini|IEMobile/i.test(ua)) {
    return 'mobile';
  }
  return 'desktop';
}

function dayBerlinFromSec(tsSec) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(tsSec * 1000));
  } catch {
    return new Date(tsSec * 1000).toISOString().slice(0, 10);
  }
}

export function recordUsageEvents(rawEvents, client) {
  const db = getDb();
  const nowSec = Math.floor(Date.now() / 1000);
  const cleanClient = client === 'mobile' ? 'mobile' : 'desktop';

  const normalized = [];
  for (const ev of rawEvents.slice(0, 50)) {
    if (!ev || typeof ev !== 'object') continue;
    const area = sanitizeToken(ev.area, 100);
    if (!area) continue;
    const action = sanitizeToken(ev.action, 40, 'click');
    const path = sanitizePath(ev.path);
    let ts = Number(ev.ts);
    if (!Number.isFinite(ts) || ts < 1_600_000_000 || ts > nowSec + 300) {
      ts = nowSec;
    } else if (ts > 1_000_000_000_000) {
      ts = Math.floor(ts / 1000);
    } else {
      ts = Math.floor(ts);
    }
    normalized.push({ ts, day: dayBerlinFromSec(ts), path, area, action, client: cleanClient });
  }

  if (!normalized.length) return 0;

  const insEvent = db.prepare(
    'INSERT INTO usage_events (ts, path, area, action, client) VALUES (?, ?, ?, ?, ?)'
  );
  const upsertDaily = db.prepare(`
    INSERT INTO usage_daily (day, path, area, action, client, count)
    VALUES (?, ?, ?, ?, ?, 1)
    ON CONFLICT(day, path, area, action, client) DO UPDATE SET count = count + 1
  `);
  const upsertTotal = db.prepare(`
    INSERT INTO usage_totals (path, area, action, count)
    VALUES (?, ?, ?, 1)
    ON CONFLICT(path, area, action) DO UPDATE SET count = count + 1
  `);

  const tx = db.transaction((items) => {
    for (const item of items) {
      insEvent.run(item.ts, item.path, item.area, item.action, item.client);
      upsertDaily.run(item.day, item.path, item.area, item.action, item.client);
      upsertTotal.run(item.path, item.area, item.action);
    }
  });
  tx(normalized);

  // Throttled 90-day raw event retention
  const nowMs = Date.now();
  if (nowMs - lastCleanupMs > CLEANUP_INTERVAL_MS) {
    lastCleanupMs = nowMs;
    try {
      const cutoff = nowSec - RETENTION_DAYS * 86400;
      db.prepare('DELETE FROM usage_events WHERE ts < ?').run(cutoff);
    } catch {
      // Ignore cleanup errors
    }
  }

  return normalized.length;
}

function promEscape(v) {
  return String(v ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, ' ');
}

export function renderPrometheusMetrics() {
  const db = getDb();
  const totals = db
    .prepare('SELECT path, area, action, count FROM usage_totals ORDER BY path, area, action')
    .all();

  const cutoff24h = Math.floor(Date.now() / 1000) - 86400;
  const count24h = db
    .prepare('SELECT COUNT(*) as c FROM usage_events WHERE ts >= ?')
    .get(cutoff24h)?.c || 0;

  const lines = [
    '# HELP hub_usage_events_total Total Hub UI usage events by path, area, and action.',
    '# TYPE hub_usage_events_total counter',
  ];

  for (const row of totals) {
    lines.push(
      `hub_usage_events_total{path="${promEscape(row.path)}",area="${promEscape(row.area)}",action="${promEscape(row.action)}"} ${Number(row.count) || 0}`
    );
  }

  lines.push('# HELP hub_usage_events_24h Hub UI usage events recorded in the last 24 hours.');
  lines.push('# TYPE hub_usage_events_24h gauge');
  lines.push(`hub_usage_events_24h ${Number(count24h) || 0}`);

  lines.push('# HELP hub_usage_tracked_areas_total Number of registered Hub UI areas.');
  lines.push('# TYPE hub_usage_tracked_areas_total gauge');
  lines.push(`hub_usage_tracked_areas_total ${KNOWN_AREAS.length}`);
  lines.push('');

  return lines.join('\n');
}

function numVal(row) {
  if (!row?.value || row.value.length < 2) return null;
  const n = Number(row.value[1]);
  return Number.isFinite(n) ? n : null;
}

async function fetchPrometheusTraffic(days) {
  const win = `${days}d`;
  const [bytesInc, bytesCur, connsInc, connsCur, activeRows, listenRows, upRows] = await Promise.all([
    promQuery(`sum by (host, port, service, src, dir) (increase(lab_port_bytes_total[${win}]))`),
    promQuery('lab_port_bytes_total'),
    promQuery(`sum by (host, port, service, src) (increase(lab_port_connections_total[${win}]))`),
    promQuery('lab_port_connections_total'),
    promQuery('lab_port_active_connections'),
    promQuery('lab_port_listening'),
    promQuery('lab_service_up'),
  ]);

  const byKey = new Map();
  const ensure = (host, port, service) => {
    const key = `${host}|${port}|${service}`;
    let rec = byKey.get(key);
    if (!rec) {
      rec = {
        host,
        port: Number(port) || port,
        service,
        listening: false,
        up: null,
        activeConnections: 0,
        connectionsTotal: 0,
        connectionsHuman: 0,
        connectionsMachine: 0,
        bytesIn: 0,
        bytesOut: 0,
        bytesHuman: 0,
        bytesMachine: 0,
        bySrc: {},
      };
      byKey.set(key, rec);
    }
    return rec;
  };

  for (const r of listenRows) {
    const m = r.metric || {};
    if (!m.host || !m.port || !m.service) continue;
    const rec = ensure(m.host, m.port, m.service);
    rec.listening = numVal(r) === 1;
  }

  const upMap = new Map();
  for (const r of upRows) {
    const m = r.metric || {};
    if (!m.host || !m.service) continue;
    upMap.set(`${m.host}|${m.service}`, numVal(r) === 1);
  }

  // Prefer increase([Nd]); if increase has 0 samples for a newly created series, fall back to current value
  const bytesRows = bytesInc.length > 0 ? bytesInc : bytesCur;
  const connsRows = connsInc.length > 0 ? connsInc : connsCur;

  // Merge current counter values when increase() returned 0 because the series just started (<2 scrapes)
  const curByteMap = new Map();
  for (const r of bytesCur) {
    const m = r.metric || {};
    const v = numVal(r);
    if (m.host && m.port && m.service && m.src && m.dir && v != null) {
      curByteMap.set(`${m.host}|${m.port}|${m.service}|${m.src}|${m.dir}`, v);
    }
  }
  const curConnMap = new Map();
  for (const r of connsCur) {
    const m = r.metric || {};
    const v = numVal(r);
    if (m.host && m.port && m.service && m.src && v != null) {
      curConnMap.set(`${m.host}|${m.port}|${m.service}|${m.src}`, v);
    }
  }

  for (const r of bytesRows) {
    const m = r.metric || {};
    if (!m.host || !m.port || !m.service || !m.src || !m.dir) continue;
    let v = numVal(r) || 0;
    if (v === 0 && bytesRows === bytesInc) {
      const cur = curByteMap.get(`${m.host}|${m.port}|${m.service}|${m.src}|${m.dir}`) || 0;
      if (cur > 0) v = cur;
    }
    const val = Math.max(0, Math.round(v));
    const rec = ensure(m.host, m.port, m.service);
    const s = rec.bySrc[m.src] || (rec.bySrc[m.src] = { connections: 0, bytesIn: 0, bytesOut: 0, active: 0 });
    if (m.dir === 'in') {
      rec.bytesIn += val;
      s.bytesIn += val;
    } else if (m.dir === 'out') {
      rec.bytesOut += val;
      s.bytesOut += val;
    }
    if (HUMAN_SRCS.has(m.src)) rec.bytesHuman += val;
    else rec.bytesMachine += val;
  }

  for (const r of connsRows) {
    const m = r.metric || {};
    if (!m.host || !m.port || !m.service || !m.src) continue;
    let v = numVal(r) || 0;
    if (v === 0 && connsRows === connsInc) {
      const cur = curConnMap.get(`${m.host}|${m.port}|${m.service}|${m.src}`) || 0;
      if (cur > 0) v = cur;
    }
    const val = Math.max(0, Math.round(v));
    const rec = ensure(m.host, m.port, m.service);
    const s = rec.bySrc[m.src] || (rec.bySrc[m.src] = { connections: 0, bytesIn: 0, bytesOut: 0, active: 0 });
    s.connections += val;
    rec.connectionsTotal += val;
    if (HUMAN_SRCS.has(m.src)) rec.connectionsHuman += val;
    else rec.connectionsMachine += val;
  }

  for (const r of activeRows) {
    const m = r.metric || {};
    if (!m.host || !m.port || !m.service || !m.src) continue;
    const val = Math.max(0, Math.round(numVal(r) || 0));
    if (val === 0 && !byKey.has(`${m.host}|${m.port}|${m.service}`)) continue;
    const rec = ensure(m.host, m.port, m.service);
    rec.activeConnections += val;
    const s = rec.bySrc[m.src] || (rec.bySrc[m.src] = { connections: 0, bytesIn: 0, bytesOut: 0, active: 0 });
    s.active += val;
  }

  const services = [...byKey.values()].map((rec) => {
    const upVal = upMap.get(`${rec.host}|${rec.service}`);
    return {
      ...rec,
      up: upVal != null ? upVal : rec.listening,
      bytesTotal: rec.bytesIn + rec.bytesOut,
    };
  });

  services.sort((a, b) => {
    if (b.bytesHuman !== a.bytesHuman) return b.bytesHuman - a.bytesHuman;
    if (b.bytesTotal !== a.bytesTotal) return b.bytesTotal - a.bytesTotal;
    if (b.connectionsTotal !== a.connectionsTotal) return b.connectionsTotal - a.connectionsTotal;
    return `${a.host}:${a.service}`.localeCompare(`${b.host}:${b.service}`);
  });

  const unusedServices = services
    .filter((s) => s.listening && s.bytesHuman === 0 && s.connectionsHuman === 0)
    .map((s) => ({
      host: s.host,
      port: s.port,
      service: s.service,
      connectionsMachine: s.connectionsMachine,
      bytesMachine: s.bytesMachine,
    }));

  return { services, unusedServices };
}

export async function getUsageSummary({ days = 7, includeTraffic = true } = {}) {
  const cleanDays = Math.min(90, Math.max(1, Number.parseInt(days, 10) || 7));
  const db = getDb();
  const nowSec = Math.floor(Date.now() / 1000);
  const cutoffSec = nowSec - cleanDays * 86400;

  const totalRow = db
    .prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN area = 'page' AND action = 'view' THEN 1 ELSE 0 END) as pageViews,
         SUM(CASE WHEN NOT (area = 'page' AND action = 'view') THEN 1 ELSE 0 END) as interactions
       FROM usage_events
       WHERE ts >= ?`
    )
    .get(cutoffSec);

  const clientRows = db
    .prepare('SELECT client, COUNT(*) as count FROM usage_events WHERE ts >= ? GROUP BY client')
    .all(cutoffSec);
  const byClient = { desktop: 0, mobile: 0 };
  for (const r of clientRows) {
    byClient[r.client] = Number(r.count) || 0;
  }

  const pageRows = db
    .prepare(
      `SELECT path,
              SUM(CASE WHEN area = 'page' AND action = 'view' THEN 1 ELSE 0 END) as views,
              SUM(CASE WHEN NOT (area = 'page' AND action = 'view') THEN 1 ELSE 0 END) as interactions,
              MAX(ts) as lastSeen
       FROM usage_events
       WHERE ts >= ?
       GROUP BY path
       ORDER BY views DESC, interactions DESC`
    )
    .all(cutoffSec);

  const areaRows = db
    .prepare(
      `SELECT area,
              MAX(path) as path,
              COUNT(*) as count,
              MAX(ts) as lastSeen
       FROM usage_events
       WHERE ts >= ? AND NOT (area = 'page' AND action = 'view')
       GROUP BY area
       ORDER BY count DESC, lastSeen DESC`
    )
    .all(cutoffSec);

  const seenAreas = new Set();
  const topAreas = areaRows.map((r) => {
    seenAreas.add(r.area);
    const meta = KNOWN_AREA_MAP.get(r.area);
    return {
      area: r.area,
      path: meta?.path || r.path,
      label: meta?.label || r.area,
      group: meta?.group || 'Sonstige',
      count: Number(r.count) || 0,
      lastSeen: r.lastSeen ? new Date(r.lastSeen * 1000).toISOString() : null,
    };
  });

  const unusedAreas = KNOWN_AREAS.filter((a) => !seenAreas.has(a.area));

  const cutoffDay = dayBerlinFromSec(cutoffSec);
  const dailyRows = db
    .prepare(
      `SELECT day,
              SUM(CASE WHEN area = 'page' AND action = 'view' THEN count ELSE 0 END) as views,
              SUM(CASE WHEN NOT (area = 'page' AND action = 'view') THEN count ELSE 0 END) as interactions,
              SUM(count) as total
       FROM usage_daily
       WHERE day >= ?
       GROUP BY day
       ORDER BY day ASC`
    )
    .all(cutoffDay);

  let traffic = null;
  let trafficError = null;
  if (includeTraffic) {
    try {
      traffic = await fetchPrometheusTraffic(cleanDays);
    } catch (e) {
      trafficError = String(e?.message || e || 'Prometheus nicht erreichbar');
    }
  }

  return {
    days: cleanDays,
    generatedAt: new Date().toISOString(),
    totalEvents: Number(totalRow?.total) || 0,
    pageViews: Number(totalRow?.pageViews) || 0,
    interactions: Number(totalRow?.interactions) || 0,
    byClient,
    topPages: pageRows.map((r) => ({
      path: r.path,
      views: Number(r.views) || 0,
      interactions: Number(r.interactions) || 0,
      lastSeen: r.lastSeen ? new Date(r.lastSeen * 1000).toISOString() : null,
    })),
    topAreas,
    unusedAreas,
    knownAreasCount: KNOWN_AREAS.length,
    daily: dailyRows.map((r) => ({
      day: r.day,
      views: Number(r.views) || 0,
      interactions: Number(r.interactions) || 0,
      total: Number(r.total) || 0,
    })),
    traffic,
    trafficError,
  };
}
