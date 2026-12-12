export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import {
  listGoals,
  getGoalById,
  validateGoalInput,
  parseProjectIds,
} from '@/lib/goals';

// GET /api/goals?horizon=&status=
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const horizon = searchParams.get('horizon');
    const status = searchParams.get('status');
    const db = getDb();
    const goals = listGoals(db, { horizon, status });
    return Response.json(goals, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

// POST /api/goals
export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Ungültiges JSON' }, { status: 400 });
  }

  const err = validateGoalInput(body, false);
  if (err) {
    return Response.json({ error: err }, { status: 400 });
  }

  try {
    const db = getDb();
    const linked = parseProjectIds(body.linked_project_ids || []);
    const progress = Math.max(0, Math.min(100, Math.round(Number(body.progress) || 0)));
    const info = db.prepare(`
      INSERT INTO goals (title, why, horizon, status, progress, linked_project_ids, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      body.title.trim(),
      String(body.why || '').trim(),
      body.horizon || 'month',
      body.status || 'active',
      progress,
      JSON.stringify(linked),
      String(body.notes || '').trim()
    );

    const created = getGoalById(db, info.lastInsertRowid);
    return Response.json(created, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
