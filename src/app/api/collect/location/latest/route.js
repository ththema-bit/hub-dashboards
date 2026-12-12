export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { getLatestLocation } from '@/lib/collect';

// GET /api/collect/location/latest?src=
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const src = searchParams.get('src') || null;
    const db = getDb();
    const data = getLatestLocation(db, src);
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
