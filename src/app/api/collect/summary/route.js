export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { getCollectSummary, isValidDay, todayBerlin } from '@/lib/collect';

// GET /api/collect/summary?day=YYYY-MM-DD
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const dayParam = searchParams.get('day');
    if (dayParam && !isValidDay(dayParam)) {
      return Response.json({ error: 'Ungültiges Datum (erwartet YYYY-MM-DD)' }, { status: 400 });
    }
    const day = dayParam || todayBerlin();
    const db = getDb();
    const summary = getCollectSummary(db, day);
    return Response.json(summary, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
