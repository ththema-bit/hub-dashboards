'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

export async function POST(request) {
  const body = await request.json();
  const { title, description, priority, project_id, due_date, reminder_date } = body;

  if (!title) {
    return new Response(JSON.stringify({ error: 'Title is required' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }

  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO todos (title, description, priority, project_id, due_date, reminder_date)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(title, description || '', priority || 'medium', project_id || null, due_date || null, reminder_date || null);

  const todo = db.prepare('SELECT * FROM todos WHERE id = ?').get(result.lastInsertRowid);
  return new Response(JSON.stringify(todo), { status: 201, headers: { 'Content-Type': 'application/json' } });
}