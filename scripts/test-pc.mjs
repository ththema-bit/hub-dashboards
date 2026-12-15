#!/usr/bin/env node
/**
 * Integrationstests für die PC-Telemetrie (/api/pc, /api/pc/history, /api/lab).
 *
 * Aufruf:
 *   node scripts/test-pc.mjs [BASE_URL] [--mode=live|offline]
 *
 * Beispiele:
 *   node scripts/test-pc.mjs http://127.0.0.1:3099 --mode=live
 *   node scripts/test-pc.mjs http://127.0.0.1:3098 --mode=offline
 */

const args = process.argv.slice(2);
const BASE = (args.find((a) => !a.startsWith('--')) || process.env.TEST_BASE || 'http://127.0.0.1:3000').replace(/\/$/, '');
const modeArg = args.find((a) => a.startsWith('--mode='));
const MODE = modeArg ? modeArg.slice('--mode='.length) : 'live';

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

async function getJson(path) {
  const r = await fetch(`${BASE}${path}`, { cache: 'no-store' });
  const text = await r.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  return { status: r.status, json, text };
}

console.log(`== PC Telemetry Tests (${MODE}) gegen ${BASE} ==`);

if (MODE === 'offline') {
  const pc = await getJson('/api/pc?refresh=1');
  check('GET /api/pc liefert HTTP 200 auch wenn PC aus', pc.status === 200, `status=${pc.status}`);
  check('online === false & status === "off"', pc.json?.online === false && pc.json?.status === 'off', JSON.stringify(pc.json));
  check('lastSeenAgoSec ist plausibel (Zahl >= 0)', typeof pc.json?.lastSeenAgoSec === 'number' && pc.json.lastSeenAgoSec >= 0, `val=${pc.json?.lastSeenAgoSec}`);
  check('warnings ist leeres Array', Array.isArray(pc.json?.warnings) && pc.json.warnings.length === 0, JSON.stringify(pc.json?.warnings));

  const htmlRes = await fetch(`${BASE}/pc`, { cache: 'no-store' });
  const html = await htmlRes.text();
  check('GET /pc liefert HTTP 200 (keine Fehlerseite)', htmlRes.status === 200 && html.includes('<!DOCTYPE html'), `status=${htmlRes.status}`);
} else {
  const pc = await getJson('/api/pc?refresh=1');
  check('GET /api/pc -> 200', pc.status === 200, `status=${pc.status} body=${pc.text.slice(0, 200)}`);
  const d = pc.json || {};
  check('PC online === true', d.online === true && d.status === 'up', `online=${d.online} status=${d.status}`);
  check('Uptime > 0', typeof d.uptimeSec === 'number' && d.uptimeSec > 0, `uptimeSec=${d.uptimeSec}`);
  check('CPU Name dynamisch aus Label', typeof d.cpu?.name === 'string' && d.cpu.name.length > 0 && d.cpu.name !== 'CPU', `cpu.name=${d.cpu?.name}`);
  check('CPU Temp plausibel (20..110 °C)', d.cpu?.tempC >= 20 && d.cpu?.tempC <= 110, `tempC=${d.cpu?.tempC}`);
  check('CPU Watt > 0', d.cpu?.powerW > 0, `powerW=${d.cpu?.powerW}`);
  check('CPU Kerne vorhanden', Array.isArray(d.cpu?.cores) && d.cpu.cores.length >= 4, `cores=${d.cpu?.cores?.length}`);
  check('GPU Name dynamisch aus Label', typeof d.gpu?.name === 'string' && d.gpu.name.length > 0, `gpu.name=${d.gpu?.name}`);
  check('GPU Temp plausibel (20..110 °C)', d.gpu?.tempC >= 20 && d.gpu?.tempC <= 110, `gpu.tempC=${d.gpu?.tempC}`);
  check('GPU Hotspot plausibel (20..115 °C)', d.gpu?.hotspotC >= 20 && d.gpu?.hotspotC <= 115, `gpu.hotspotC=${d.gpu?.hotspotC}`);
  check('GPU Watt > 0', d.gpu?.powerW > 0, `gpu.powerW=${d.gpu?.powerW}`);
  check('Gesamt-Watt CPU+GPU > 0', d.totalPowerW > 0, `totalPowerW=${d.totalPowerW}`);
  check('RAM used/total vorhanden', d.ram?.totalBytes > 0 && d.ram?.usedBytes > 0 && d.ram?.usedPct > 0, JSON.stringify(d.ram));
  check('Speicher Drives & Volumes vorhanden', (d.storage?.drives?.length || 0) > 0 && (d.storage?.volumes?.length || 0) > 0, `drives=${d.storage?.drives?.length} vols=${d.storage?.volumes?.length}`);
  check('Lüfter nur RPM > 0', (d.fans?.board || []).every((f) => f.rpm > 0), JSON.stringify(d.fans?.board));
  check('Cache aktiv beim 2. Abruf', (await getJson('/api/pc')).json?.cached === true, 'expected cached=true');

  // History endpoints
  for (const r of ['1h', '6h', '24h', '7d']) {
    const h = await getJson(`/api/pc/history?range=${r}`);
    check(
      `GET /api/pc/history?range=${r} -> 200 mit Punkten`,
      h.status === 200 && Array.isArray(h.json?.points) && h.json.points.length > 0 && Boolean(h.json?.charts?.temps && h.json?.charts?.power && h.json?.charts?.load),
      `status=${h.status} pts=${h.json?.points?.length}`
    );
  }

  const badRange = await getJson('/api/pc/history?range=30d');
  check('GET /api/pc/history?range=30d -> 400', badRange.status === 400, `status=${badRange.status}`);

  // /api/lab Windows PC enrichment
  const lab = await getJson('/api/lab?refresh=1');
  const winDev = (lab.json?.devices || []).find((x) => x.type === 'windows');
  check(
    'GET /api/lab enthält PC-Telemetrie (CPU-Temp, GPU, Gesamt-Watt)',
    lab.status === 200 && winDev?.status === 'up' && winDev?.cpuTempC >= 20 && winDev?.pcGpu?.tempC >= 20 && winDev?.totalPowerW > 0,
    JSON.stringify({ status: winDev?.status, cpuTempC: winDev?.cpuTempC, pcGpu: winDev?.pcGpu, totalPowerW: winDev?.totalPowerW })
  );
}

console.log(`\nErgebnis: ${passed} ok, ${failed} fehlgeschlagen`);
if (failed > 0) process.exit(1);
