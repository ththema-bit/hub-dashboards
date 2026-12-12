'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

export async function GET(request, { params }) {
  const db = getDb();
  const reminder = db.prepare('SELECT * FROM reminders WHERE id = ?').get(params.id);
  if (!reminder) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  return new Response(JSON.stringify(reminder), { headers: { 'Content-Type': 'application/json' } });
}

export async function PATCH(request, { params }) {
  const body = await request.json();
  const db = getDb();
  const existing = db.prepare('SELECT * FROM reminders WHERE id = ?').get(params.id);
  if (!existing) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });

  const fields = [];
  const values = [];
  for (const [key, val] of Object.entries(body)) {
    if (['title', 'message', 'remind_at', 'type', 'active'].includes(key)) {
      fields.push(`${key} = ?`);
      values.push(val);
    }
  }
  values.push(params.id);
  if (fields.length === 0) return new Response(JSON.stringify({ error: 'No valid fields' }), { status: 400, headers: { 'Content-Type': 'application/json' } });

  db.prepare(`UPDATE reminders SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  const updated = db.prepare('SELECT * FROM reminders WHERE id = ?').get(params.id);
  return new Response(JSON.stringify(updated), { headers: { 'Content-Type': 'application/json' } });
}

export async function DELETE(request, { params }) {
  const db = getDb();
  db.prepare('DELETE FROM reminders WHERE id = ?').run(params.id);
  return new Response(JSON.stringify({ deleted: true }), { headers: { 'Content-Type': 'application/json' } });
}