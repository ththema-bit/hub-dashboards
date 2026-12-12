export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import {
  checkCollectAuth,
  readJsonWithLimit,
  validateUrlsPayload,
  storeUrls,
  parseTsParam,
} from '@/lib/collect';

// GET /api/collect/urls?from=&to=&device=&limit=
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const fromRaw = searchParams.get('from');
    const toRaw = searchParams.get('to');
    const device = searchParams.get('device');
    const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 500, 1), 5000);

    const from = fromRaw ? parseTsParam(fromRaw, false) : null;
    const to = toRaw ? parseTsParam(toRaw, true) : null;
    if (fromRaw && from === null) return Response.json({ error: 'Ungültiger Parameter "from"' }, { status: 400 });
    if (toRaw && to === null) return Response.json({ error: 'Ungültiger Parameter "to"' }, { status: 400 });

    const conds = [];
    const vals = [];
    if (from !== null) { conds.push('ts >= ?'); vals.push(from); }
    if (to !== null) { conds.push('ts <= ?'); vals.push(to); }
    if (device) { conds.push('device = ?'); vals.push(device); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    vals.push(limit);

    const db = getDb();
    const entries = db.prepare(`
      SELECT ts, url, domain, title, app, device
      FROM collect_urls
      ${where}
      ORDER BY ts DESC
      LIMIT ?
    `).all(...vals);

    return Response.json({ entries, count: entries.length }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

// POST /api/collect/urls - { entries: [{ ts, url, title, app, device }] }
export async function POST(request) {
  if (!checkCollectAuth(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = await readJsonWithLimit(request);
  if (parsed.error) {
    return Response.json({ error: parsed.error }, { status: parsed.status });
  }

  const err = validateUrlsPayload(parsed.body);
  if (err) {
    return Response.json({ error: err }, { status: 400 });
  }

  try {
    const db = getDb();
    const res = storeUrls(db, parsed.body.entries);
    return Response.json(res, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
