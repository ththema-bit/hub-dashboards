'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

export async function POST(request) {
  const body = await request.json();
  const { title, content, source, tags } = body;
  if (!title) return new Response(JSON.stringify({ error: 'Title required' }), { status: 400, headers: { 'Content-Type': 'application/json' } });

  const db = getDb();
  const stmt = db.prepare('INSERT INTO session_logs (title, content, source, tags) VALUES (?, ?, ?, ?)');
  const result = stmt.run(title, content || '', source || 'manual', JSON.stringify(tags || []));
  const log = db.prepare('SELECT * FROM session_logs WHERE id = ?').get(result.lastInsertRowid);
  return new Response(JSON.stringify(log), { status: 201, headers: { 'Content-Type': 'application/json' } });
}