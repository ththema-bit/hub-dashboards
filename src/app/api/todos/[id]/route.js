'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

// GET /api/todos/:id
export async function GET(request, { params }) {
  const db = getDb();
  const todo = db.prepare('SELECT * FROM todos WHERE id = ?').get(params.id);
  if (!todo) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  return new Response(JSON.stringify(todo), { headers: { 'Content-Type': 'application/json' } });
}

// PATCH /api/todos/:id - update todo
export async function PATCH(request, { params }) {
  const body = await request.json();
  const db = getDb();

  const existing = db.prepare('SELECT * FROM todos WHERE id = ?').get(params.id);
  if (!existing) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });

  const fields = [];
  const values = [];
  for (const [key, val] of Object.entries(body)) {
    if (['title', 'description', 'status', 'priority', 'project_id', 'due_date', 'reminder_date'].includes(key)) {
      fields.push(`${key} = ?`);
      values.push(val);
    }
  }

  if (body.status === 'done' && existing.status !== 'done') {
    fields.push('completed_at = datetime(\'now\')');
  }

  fields.push("updated_at = datetime('now')");
  values.push(params.id);

  if (fields.length === 1) return new Response(JSON.stringify({ error: 'No valid fields to update' }), { status: 400, headers: { 'Content-Type': 'application/json' } });

  db.prepare(`UPDATE todos SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  const updated = db.prepare('SELECT * FROM todos WHERE id = ?').get(params.id);
  return new Response(JSON.stringify(updated), { headers: { 'Content-Type': 'application/json' } });
}

// DELETE /api/todos/:id
export async function DELETE(request, { params }) {
  const db = getDb();
  const result = db.prepare('DELETE FROM todos WHERE id = ?').run(params.id);
  if (result.changes === 0) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  return new Response(JSON.stringify({ deleted: true }), { headers: { 'Content-Type': 'application/json' } });
}