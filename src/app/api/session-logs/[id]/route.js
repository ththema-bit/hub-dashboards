'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

export async function GET(request, { params }) {
  const db = getDb();
  const log = db.prepare('SELECT * FROM session_logs WHERE id = ?').get(params.id);
  if (!log) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  return new Response(JSON.stringify(log), { headers: { 'Content-Type': 'application/json' } });
}

export async function DELETE(request, { params }) {
  const db = getDb();
  db.prepare('DELETE FROM session_logs WHERE id = ?').run(params.id);
  return new Response(JSON.stringify({ deleted: true }), { headers: { 'Content-Type': 'application/json' } });
}