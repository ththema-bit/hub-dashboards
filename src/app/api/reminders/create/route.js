'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

export async function POST(request) {
  const body = await request.json();
  const { title, message, remind_at, type } = body;
  if (!title || !remind_at) return new Response(JSON.stringify({ error: 'Title and remind_at required' }), { status: 400, headers: { 'Content-Type': 'application/json' } });

  const db = getDb();
  const stmt = db.prepare('INSERT INTO reminders (title, message, remind_at, type) VALUES (?, ?, ?, ?)');
  const result = stmt.run(title, message || '', remind_at, type || 'once');
  const reminder = db.prepare('SELECT * FROM reminders WHERE id = ?').get(result.lastInsertRowid);
  return new Response(JSON.stringify(reminder), { status: 201, headers: { 'Content-Type': 'application/json' } });
}