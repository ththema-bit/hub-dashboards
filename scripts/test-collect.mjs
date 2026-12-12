#!/usr/bin/env node
/**
 * Integrationstests für die Collect-API (/api/collect/*).
 *
 * Aufruf:
 *   node scripts/test-collect.mjs [BASE_URL] [--token=<COLLECT_TOKEN>]
 *
 * Beispiele:
 *   node scripts/test-collect.mjs http://localhost:3300
 *   node scripts/test-collect.mjs http://localhost:3301 --token=secret
 */

const args = process.argv.slice(2);
const BASE = (args.find(a => !a.startsWith('--')) || process.env.TEST_BASE || 'http://localhost:3300').replace(/\/$/, '');
const tokenArg = args.find(a => a.startsWith('--token='));
const TOKEN = tokenArg ? tokenArg.slice('--token='.length) : (process.env.TEST_COLLECT_TOKEN || null);

let passed = 0;
let failed = 0;

function check(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.error(`  FAIL ${name}${detail ? `  [${detail}]` : ''}`);
  }
}

async function req(method, path, body = undefined, headers = {}) {
  const h = { ...headers };
  let payload;
  if (body !== undefined) {
    if (typeof body === 'string') {
      payload = body;
      if (!h['Content-Type']) h['Content-Type'] = 'application/json';
    } else {
      payload = JSON.stringify(body);
      h['Content-Type'] = 'application/json';
    }
  }
  const r = await fetch(`${BASE}${path}`, { method, headers: h, body: payload });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  return { status: r.status, json, text };
}

const authHeaders = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};

// Fester Testtag: 2026-12-12 (Europe/Berlin = UTC+1 -> 09:00 CET = 08:00 UTC)
const TEST_DAY = '2026-12-12';
const T0 = Date.parse('2026-12-12T08:00:00Z');
const T1 = Date.parse('2026-12-12T08:20:00Z');
const T2 = Date.parse('2026-12-12T10:00:00Z');
const T3 = Date.parse('2026-12-12T10:30:00Z');

console.log(`== Collect API Tests gegen ${BASE}${TOKEN ? ' (mit COLLECT_TOKEN)' : ' (ohne Token)'} ==`);

const locBatch = {
  points: [
    { ts: T0, lat: 48.13715, lon: 11.57612, acc: 10, alt: 518, speed: 0, src: 'test-phone' },
    { ts: T1, lat: 48.13720, lon: 11.57618, acc: 14, alt: 519, speed: 0.2, src: 'test-phone' },
    { ts: T2, lat: 48.15000, lon: 11.58000, acc: 8, src: 'test-phone' },
  ],
};

// 1. Optionaler Token-Schutz
if (TOKEN) {
  const noAuth = await req('POST', '/api/collect/location', locBatch);
  check('POST /location ohne Token -> 401', noAuth.status === 401, `got ${noAuth.status}`);

  const badAuth = await req('POST', '/api/collect/usage', { day: TEST_DAY, device: 'test-phone', apps: [] }, {
    Authorization: 'Bearer wrong-token',
  });
  check('POST /usage mit falschem Token -> 401', badAuth.status === 401, `got ${badAuth.status}`);
}

// 2. Location Batch + Idempotenz + Query + Latest
const loc1 = await req('POST', '/api/collect/location', locBatch, authHeaders);
check(
  'POST /api/collect/location speichert Batch',
  loc1.status === 200 && loc1.json?.stored === 3,
  JSON.stringify(loc1)
);

const loc2 = await req('POST', '/api/collect/location', locBatch, authHeaders);
const locRange = await req('GET', `/api/collect/location?from=${T0}&to=${T2}&src=test-phone`);
check(
  'Location Idempotenz (ts+src) & Range-Abfrage',
  loc2.status === 200 && locRange.status === 200 && locRange.json?.count === 3,
  JSON.stringify(locRange.json)
);

const locLatest = await req('GET', '/api/collect/location/latest?src=test-phone');
check(
  'GET /api/collect/location/latest liefert neuesten Punkt',
  locLatest.status === 200 && locLatest.json?.point?.ts === T2 && locLatest.json?.point?.lat === 48.15,
  JSON.stringify(locLatest.json)
);

// 3. Usage (ersetzt Tag+Gerät)
const usage1 = await req('POST', '/api/collect/usage', {
  day: TEST_DAY,
  device: 'test-phone',
  apps: [
    { pkg: 'org.mozilla.firefox', label: 'Firefox', ms: 1800000, launches: 9 },
    { pkg: 'com.old.app', label: 'OldApp', ms: 600000, launches: 2 },
  ],
}, authHeaders);
check('POST /api/collect/usage legt Tag+Gerät an', usage1.status === 200 && usage1.json?.apps === 2, JSON.stringify(usage1));

const usage2 = await req('POST', '/api/collect/usage', {
  day: TEST_DAY,
  device: 'test-phone',
  apps: [
    { pkg: 'org.mozilla.firefox', label: 'Firefox', ms: 2400000, launches: 12 },
  ],
}, authHeaders);
const usageGet = await req('GET', `/api/collect/usage?day=${TEST_DAY}&device=test-phone`);
check(
  'POST /api/collect/usage ersetzt Tag+Gerät vollständig',
  usage2.status === 200 &&
    usageGet.status === 200 &&
    usageGet.json?.count === 1 &&
    usageGet.json?.apps?.[0]?.ms === 2400000,
  JSON.stringify(usageGet.json)
);

// 4. URLs (idempotent)
const urlBatch = {
  entries: [
    { ts: T0 + 1000, url: 'https://www.example.org/docs/start', title: 'Start', app: 'Firefox', device: 'test-phone' },
    { ts: T1 + 1000, url: 'https://example.org/docs/api', title: 'API', app: 'Firefox', device: 'test-phone' },
  ],
};
const url1 = await req('POST', '/api/collect/urls', urlBatch, authHeaders);
const url2 = await req('POST', '/api/collect/urls', urlBatch, authHeaders);
const urlGet = await req('GET', `/api/collect/urls?from=${T0}&to=${T3}&device=test-phone`);
check(
  'POST /api/collect/urls speichert idempotent & extrahiert Domain',
  url1.status === 200 &&
    url2.status === 200 &&
    urlGet.status === 200 &&
    urlGet.json?.count === 2 &&
    urlGet.json?.entries?.every(e => e.domain === 'example.org'),
  JSON.stringify(urlGet.json)
);

// 5. Activity (PC, ActivityWatch-like)
const actBatch = {
  device: 'test-pc',
  events: [
    { ts: T2, duration: 900, app: 'Code', title: 'hub-dashboard' },
    { ts: T3, duration: 300, app: 'Chromium', title: 'Docs', url: 'https://docs.example.net/reference' },
  ],
};
const act1 = await req('POST', '/api/collect/activity', actBatch, authHeaders);
const act2 = await req('POST', '/api/collect/activity', actBatch, authHeaders);
const actGet = await req('GET', `/api/collect/activity?from=${T0}&to=${T3}&device=test-pc`);
check(
  'POST /api/collect/activity speichert idempotent',
  act1.status === 200 && act2.status === 200 && actGet.status === 200 && actGet.json?.count === 2,
  JSON.stringify(actGet.json)
);

// 6. Summary (Cluster, Top-Apps, Top-Domains, Geräte-Sync)
const sum = await req('GET', `/api/collect/summary?day=${TEST_DAY}`);
check(
  'GET /api/collect/summary clustert 3 Punkte in 2 Orte',
  sum.status === 200 &&
    sum.json?.day === TEST_DAY &&
    sum.json?.places?.length === 2 &&
    sum.json?.places?.[0]?.count === 2 &&
    sum.json?.places?.[1]?.count === 1,
  JSON.stringify(sum.json?.places)
);
check(
  'GET /api/collect/summary aggregiert Top-Apps (Usage + Activity)',
  sum.json?.top_apps?.some(a => a.name === 'Firefox' && a.ms === 2400000) &&
    sum.json?.top_apps?.some(a => a.name === 'Code' && a.ms === 900000),
  JSON.stringify(sum.json?.top_apps)
);
check(
  'GET /api/collect/summary aggregiert Top-Domains (URLs + Activity-URLs)',
  sum.json?.top_domains?.some(d => d.domain === 'example.org' && d.visits === 2) &&
    sum.json?.top_domains?.some(d => d.domain === 'docs.example.net' && d.visits === 1),
  JSON.stringify(sum.json?.top_domains)
);
check(
  'GET /api/collect/summary listet Geräte-Sync',
  sum.json?.devices?.some(d => d.device === 'test-phone') &&
    sum.json?.devices?.some(d => d.device === 'test-pc'),
  JSON.stringify(sum.json?.devices)
);

// 7. Validierungsfehler -> 400
const badLat = await req('POST', '/api/collect/location', { points: [{ ts: T0, lat: 999, lon: 10 }] }, authHeaders);
check('Validierung: lat > 90 -> 400', badLat.status === 400, `got ${badLat.status}`);

const badDay = await req('POST', '/api/collect/usage', { day: '2026-02-31', device: 'x', apps: [] }, authHeaders);
check('Validierung: ungültiger Tag in usage -> 400', badDay.status === 400, `got ${badDay.status}`);

const badUrl = await req('POST', '/api/collect/urls', { entries: [{ ts: T0, url: '' }] }, authHeaders);
check('Validierung: leere URL -> 400', badUrl.status === 400, `got ${badUrl.status}`);

const badAct = await req('POST', '/api/collect/activity', { device: 'pc', events: [{ ts: T0, duration: -5, app: 'x' }] }, authHeaders);
check('Validierung: negative duration -> 400', badAct.status === 400, `got ${badAct.status}`);

console.log(`\n${passed}/${passed + failed} Checks ok`);
if (failed > 0) process.exit(1);
