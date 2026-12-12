'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

// GET /api/projects
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');

  const db = getDb();
  let query = 'SELECT * FROM projects WHERE 1=1';
  const params = [];
  if (status) { query += ' AND status = ?'; params.push(status); }
  query += ' ORDER BY updated_at DESC';

  const projects = db.prepare(query).all(...params);
  // Attach todo counts
  projects.forEach(p => {
    p.todo_count = db.prepare('SELECT COUNT(*) as c FROM todos WHERE project_id = ?').get(p.id).c;
    p.done_count = db.prepare("SELECT COUNT(*) as c FROM todos WHERE project_id = ? AND status = 'done'").get(p.id).c;
  });
  return new Response(JSON.stringify(projects), { headers: { 'Content-Type': 'application/json' } });
}