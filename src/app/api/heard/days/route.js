export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { listHeardDays } from '@/lib/heard';

// GET /api/heard/days - Liste aller Mitschriften-Tage (neueste oben)
export async function GET() {
  try {
    const db = getDb();
    const days = listHeardDays(db);
    return Response.json(days, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
