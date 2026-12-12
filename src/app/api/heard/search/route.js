export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { searchHeard } from '@/lib/heard';

// GET /api/heard/search?q=...&limit=50
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') || '').trim();
  const limit = searchParams.get('limit') || '50';

  if (!q) {
    return Response.json({ q: '', results: [] }, { headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const db = getDb();
    const results = searchHeard(db, q, limit);
    return Response.json({ q, results }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
