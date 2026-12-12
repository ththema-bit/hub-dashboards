'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

// GET /api/todos - list todos with optional filters
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');
  const projectId = searchParams.get('project_id');
  const priority = searchParams.get('priority');

  const db = getDb();
  let query = 'SELECT * FROM todos WHERE 1=1';
  const params = [];

  if (status) { query += ' AND status = ?'; params.push(status); }
  if (projectId) { query += ' AND project_id = ?'; params.push(projectId); }
  if (priority) { query += ' AND priority = ?'; params.push(priority); }

  query += " ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 END, due_date ASC, created_at DESC";

  const todos = db.prepare(query).all(...params);
  return new Response(JSON.stringify(todos), { headers: { 'Content-Type': 'application/json' } });
}

// POST /api/todos - create todo (handled in create/route.js)