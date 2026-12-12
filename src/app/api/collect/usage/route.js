export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import {
  checkCollectAuth,
  readJsonWithLimit,
  validateUsagePayload,
  replaceUsageDay,
  isValidDay,
  todayBerlin,
} from '@/lib/collect';

// GET /api/collect/usage?day=YYYY-MM-DD&device=
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const dayParam = searchParams.get('day');
    const device = searchParams.get('device');
    const day = dayParam || todayBerlin();
    if (!isValidDay(day)) {
      return Response.json({ error: 'Ungültiges Datum (erwartet YYYY-MM-DD)' }, { status: 400 });
    }
    const db = getDb();
    const rows = device
      ? db.prepare('SELECT day, device, pkg, label, ms, launches, updated_at FROM collect_usage WHERE day = ? AND device = ? ORDER BY ms DESC').all(day, device)
      : db.prepare('SELECT day, device, pkg, label, ms, launches, updated_at FROM collect_usage WHERE day = ? ORDER BY ms DESC').all(day);
    return Response.json({ day, apps: rows, count: rows.length }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

// POST /api/collect/usage - { day, device, apps: [{ pkg, label, ms, launches }] }
export async function POST(request) {
  if (!checkCollectAuth(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = await readJsonWithLimit(request);
  if (parsed.error) {
    return Response.json({ error: parsed.error }, { status: parsed.status });
  }

  const err = validateUsagePayload(parsed.body);
  if (err) {
    return Response.json({ error: err }, { status: 400 });
  }

  try {
    const db = getDb();
    const res = replaceUsageDay(db, parsed.body);
    return Response.json(res, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
