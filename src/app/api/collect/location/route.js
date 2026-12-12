export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import {
  checkCollectAuth,
  readJsonWithLimit,
  validateLocationPayload,
  storeLocations,
  queryLocations,
  parseTsParam,
} from '@/lib/collect';

// GET /api/collect/location?from=&to=&src=&limit=
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const fromRaw = searchParams.get('from');
    const toRaw = searchParams.get('to');
    const src = searchParams.get('src') || null;
    const limit = searchParams.get('limit') || 5000;

    const from = fromRaw ? parseTsParam(fromRaw, false) : null;
    const to = toRaw ? parseTsParam(toRaw, true) : null;
    if (fromRaw && from === null) {
      return Response.json({ error: 'Ungültiger Parameter "from"' }, { status: 400 });
    }
    if (toRaw && to === null) {
      return Response.json({ error: 'Ungültiger Parameter "to"' }, { status: 400 });
    }

    const db = getDb();
    const points = queryLocations(db, { from, to, src, limit });
    return Response.json(
      { points, count: points.length },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

// POST /api/collect/location - { points: [{ ts, lat, lon, acc, alt?, speed?, src }] }
export async function POST(request) {
  if (!checkCollectAuth(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = await readJsonWithLimit(request);
  if (parsed.error) {
    return Response.json({ error: parsed.error }, { status: parsed.status });
  }

  const err = validateLocationPayload(parsed.body);
  if (err) {
    return Response.json({ error: err }, { status: 400 });
  }

  try {
    const db = getDb();
    const res = storeLocations(db, parsed.body.points);
    return Response.json(res, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
