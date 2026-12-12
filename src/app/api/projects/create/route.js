'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { syncProjectGoals } from '@/lib/goals';

export async function POST(request) {
  const body = await request.json();
  const { name, description, category, progress, status, link, sort_order } = body;
  if (!name) return new Response(JSON.stringify({ error: 'Name required' }), { status: 400, headers: { 'Content-Type': 'application/json' } });

  const db = getDb();
  const stmt = db.prepare('INSERT INTO projects (name, description, category, progress, status, link, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const result = stmt.run(name, description || '', category || 'general', progress || 0, status || 'active', link || '', sort_order || 0);
  if (Array.isArray(body.goal_ids)) {
    syncProjectGoals(db, result.lastInsertRowid, body.goal_ids);
  }
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(result.lastInsertRowid);
  return new Response(JSON.stringify(project), { status: 201, headers: { 'Content-Type': 'application/json' } });
}