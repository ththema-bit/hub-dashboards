'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

// GET /api/session-logs - list/search logs
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q');
  const limit = parseInt(searchParams.get('limit')) || 50;

  const db = getDb();
  let query = 'SELECT * FROM session_logs WHERE 1=1';
  const params = [];

  if (q) {
    query += ' AND (title LIKE ? OR content LIKE ?)';
    params.push(`%${q}%`, `%${q}%`);
  }

  query += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);

  const logs = db.prepare(query).all(...params);
  return new Response(JSON.stringify(logs), { headers: { 'Content-Type': 'application/json' } });
}