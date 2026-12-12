#!/usr/bin/env node
/**
 * Integrationstests für die Heard-API (/api/heard/*).
 *
 * Aufruf:
 *   node scripts/test-heard.mjs [BASE_URL] [--token=<HEARD_TOKEN>]
 *
 * Beispiele:
 *   # Ohne HEARD_TOKEN auf dem Server:
 *   node scripts/test-heard.mjs http://localhost:3300
 *
 *   # Mit HEARD_TOKEN=secret auf dem Server (prüft zusätzlich 401 ohne/mit falschem Token):
 *   node scripts/test-heard.mjs http://localhost:3301 --token=secret
 */

const args = process.argv.slice(2);
const BASE = (args.find(a => !a.startsWith('--')) || process.env.TEST_BASE || 'http://localhost:3300').replace(/\/$/, '');
const tokenArg = args.find(a => a.startsWith('--token='));
const TOKEN = tokenArg ? tokenArg.slice('--token='.length) : (process.env.TEST_HEARD_TOKEN || null);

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

const TEST_DAY = '2026-12-11';
const sampleDay = {
  day: TEST_DAY,
  lines: [
    { id: 'l1', start: 1796979600000, end: 1796979605000, text: 'Heute müssen wir den Zahnarzttermin in der Innenstadt abstimmen.' },
    { id: 'l2', start: 1796979660000, end: 1796979668000, text: 'Außerdem noch Filter für die Kaffeemaschine bestellen.' },
    { id: 'l3', start: 1796990400000, end: 1796990410000, text: 'Nachmittags kurz den Radicale-Server prüfen.' },
  ],
  digests: [
    {
      id: 'd1',
      from: 1796979600000,
      to: 1796979700000,
      title: 'Morgendliche Erledigungen',
      points: ['Zahnarzt kontaktieren', 'Kaffeefilter nachbestellen'],
      actions: ['Calendar: Zahnarzt anrufen'],
    },
  ],
  digestedUpTo: 1796979700000,
};

console.log(`== Heard API Tests gegen ${BASE}${TOKEN ? ' (mit HEARD_TOKEN)' : ' (ohne Token)'} ==`);

// Cleanup vorab (falls Reste da sind)
await req('DELETE', `/api/heard/days/${TEST_DAY}`);

// 1. Optionaler Token-Schutz
if (TOKEN) {
  const noAuth = await req('PUT', `/api/heard/days/${TEST_DAY}`, sampleDay);
  check('PUT ohne Authorization -> 401', noAuth.status === 401, `got ${noAuth.status}`);

  const badAuth = await req('PUT', `/api/heard/days/${TEST_DAY}`, sampleDay, {
    Authorization: 'Bearer falscher-token',
  });
  check('PUT mit falschem Token -> 401', badAuth.status === 401, `got ${badAuth.status}`);
}

// 2. PUT gültiger Tag
const put1 = await req('PUT', `/api/heard/days/${TEST_DAY}`, sampleDay, authHeaders);
check(
  'PUT gültiger Tag -> 200 {day, lines, digests}',
  put1.status === 200 && put1.json?.day === TEST_DAY && put1.json?.lines === 3 && put1.json?.digests === 1,
  JSON.stringify(put1)
);

// 3. GET Liste
const listRes = await req('GET', '/api/heard/days');
const listed = Array.isArray(listRes.json) ? listRes.json.find(d => d.day === TEST_DAY) : null;
check(
  'GET /api/heard/days enthält Tag mit Zählern & Digest-Titeln',
  listRes.status === 200 &&
    listed &&
    listed.line_count === 3 &&
    listed.digest_count === 1 &&
    listed.first_ms === 1796979600000 &&
    listed.last_ms === 1796990410000 &&
    Array.isArray(listed.digest_titles) &&
    listed.digest_titles[0] === 'Morgendliche Erledigungen',
  JSON.stringify(listed)
);

// 4. GET einzelner Tag
const getDay = await req('GET', `/api/heard/days/${TEST_DAY}`);
check(
  'GET /api/heard/days/{day} liefert kompletten HeardDay',
  getDay.status === 200 && getDay.json?.day === TEST_DAY && getDay.json?.lines?.length === 3 && getDay.json?.digests?.length === 1,
  JSON.stringify(getDay.json)
);

// 5. Suche (Zeile + Digest)
const search1 = await req('GET', '/api/heard/search?q=Zahnarzt');
const hits1 = (search1.json?.results || []).filter(r => r.day === TEST_DAY);
check(
  'GET /api/heard/search findet Zeile UND Digest',
  search1.status === 200 &&
    hits1.some(h => h.type === 'line' && h.id === 'l1') &&
    hits1.some(h => h.type === 'digest' && h.id === 'd1') &&
    hits1.every(h => typeof h.ts === 'number' && typeof h.snippet === 'string' && h.snippet.length > 0),
  JSON.stringify(hits1)
);

// 6. Idempotenz: zweimal PUT = keine Dubletten
const put2 = await req('PUT', `/api/heard/days/${TEST_DAY}`, sampleDay, authHeaders);
const search2 = await req('GET', '/api/heard/search?q=Zahnarzt');
const hits2 = (search2.json?.results || []).filter(r => r.day === TEST_DAY);
check(
  'Idempotenz: zweimal PUT erzeugt keine Dubletten',
  put2.status === 200 && hits2.length === hits1.length && hits2.length === 2,
  `hits1=${hits1.length}, hits2=${hits2.length}`
);

// 7. Komplettes Ersetzen: entfernte Zeile ist nicht mehr suchbar
const updatedDay = {
  ...sampleDay,
  lines: [sampleDay.lines[0], { id: 'l4', start: 1796994000000, end: 1796994010000, text: 'Abends noch Brot backen.' }],
};
const put3 = await req('PUT', `/api/heard/days/${TEST_DAY}`, updatedDay, authHeaders);
const searchOld = await req('GET', '/api/heard/search?q=Radicale');
const searchNew = await req('GET', '/api/heard/search?q=backen');
check(
  'PUT ersetzt Tag vollständig (alte Zeile weg, neue Zeile auffindbar)',
  put3.status === 200 &&
    put3.json?.lines === 2 &&
    !(searchOld.json?.results || []).some(r => r.day === TEST_DAY) &&
    (searchNew.json?.results || []).some(r => r.day === TEST_DAY && r.id === 'l4'),
  JSON.stringify({ put3: put3.json, old: searchOld.json, neu: searchNew.json })
);

// 8. Validierung
const badDate = await req('PUT', '/api/heard/days/2026-02-31', { ...sampleDay, day: '2026-02-31' }, authHeaders);
check('Validierung: ungültiges Datum -> 400', badDate.status === 400, `got ${badDate.status}`);

const mismatch = await req('PUT', `/api/heard/days/${TEST_DAY}`, { ...sampleDay, day: '2026-12-10' }, authHeaders);
check('Validierung: Pfad != body.day -> 400', mismatch.status === 400, `got ${mismatch.status}`);

const badLines = await req('PUT', `/api/heard/days/${TEST_DAY}`, { day: TEST_DAY, lines: 'nope', digests: [] }, authHeaders);
check('Validierung: lines kein Array -> 400', badLines.status === 400, `got ${badLines.status}`);

// 9. Größenlimit > 5 MB -> 413
const hugeText = 'x'.repeat(5 * 1024 * 1024 + 2048);
const hugeRes = await req(
  'PUT',
  `/api/heard/days/${TEST_DAY}`,
  JSON.stringify({ day: TEST_DAY, lines: [{ id: 'big', start: 1, end: 2, text: hugeText }], digests: [] }),
  authHeaders
);
check('Größenlimit > 5 MB -> 413', hugeRes.status === 413, `got ${hugeRes.status}`);

// 10. DELETE + 404 danach + aus Suche verschwunden
const delRes = await req('DELETE', `/api/heard/days/${TEST_DAY}`);
const afterDelGet = await req('GET', `/api/heard/days/${TEST_DAY}`);
const afterDelSearch = await req('GET', '/api/heard/search?q=Zahnarzt');
check(
  'DELETE entfernt Tag + Sucheinträge',
  delRes.status === 200 &&
    delRes.json?.deleted === true &&
    afterDelGet.status === 404 &&
    !(afterDelSearch.json?.results || []).some(r => r.day === TEST_DAY),
  JSON.stringify({ del: delRes.status, get: afterDelGet.status, hits: afterDelSearch.json?.results })
);

console.log(`\n${passed}/${passed + failed} Checks ok`);
if (failed > 0) process.exit(1);
