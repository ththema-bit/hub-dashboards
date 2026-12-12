'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { syncProjectGoals, unlinkProjectFromGoals } from '@/lib/goals';

export async function GET(request, { params }) {
  const db = getDb();
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(params.id);
  if (!project) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  return new Response(JSON.stringify(project), { headers: { 'Content-Type': 'application/json' } });
}

export async function PATCH(request, { params }) {
  const body = await request.json();
  const db = getDb();
  const existing = db.prepare('SELECT * FROM projects WHERE id = ?').get(params.id);
  if (!existing) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });

  const fields = [];
  const values = [];
  for (const [key, val] of Object.entries(body)) {
    if (['name', 'description', 'status', 'category', 'progress', 'link', 'sort_order'].includes(key)) {
      fields.push(`${key} = ?`);
      values.push(val);
    }
  }
  fields.push("updated_at = datetime('now')");
  values.push(params.id);

  db.prepare(`UPDATE projects SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  if (Array.isArray(body.goal_ids)) {
    syncProjectGoals(db, params.id, body.goal_ids);
  }
  const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(params.id);
  return new Response(JSON.stringify(updated), { headers: { 'Content-Type': 'application/json' } });
}

export async function DELETE(request, { params }) {
  const db = getDb();
  // Todos des Projekts nicht mitloeschen, sondern loesen: sie landen in "Ohne Projekt".
  // (Ohne das scheitert das Loeschen an der Foreign-Key-Pruefung, sobald ein Projekt Todos hat.)
  db.transaction(() => {
    db.prepare("UPDATE todos SET project_id = NULL, updated_at = datetime('now') WHERE project_id = ?").run(params.id);
    unlinkProjectFromGoals(db, params.id);
    db.prepare('DELETE FROM projects WHERE id = ?').run(params.id);
  })();
  return new Response(JSON.stringify({ deleted: true }), { headers: { 'Content-Type': 'application/json' } });
}