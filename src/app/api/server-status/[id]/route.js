'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

export async function GET(request, { params }) {
  const db = getDb();
  const entry = db.prepare('SELECT * FROM server_status WHERE id = ?').get(params.id);
  if (!entry) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  return new Response(JSON.stringify(entry), { headers: { 'Content-Type': 'application/json' } });
}