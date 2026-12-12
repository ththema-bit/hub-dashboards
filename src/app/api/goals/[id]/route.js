export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { getGoalById, validateGoalInput, parseProjectIds } from '@/lib/goals';

// GET /api/goals/[id]
export async function GET(_request, { params }) {
  try {
    const db = getDb();
    const goal = getGoalById(db, params.id);
    if (!goal) return Response.json({ error: 'Not found' }, { status: 404 });
    return Response.json(goal, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

// PATCH /api/goals/[id]
export async function PATCH(request, { params }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Ungültiges JSON' }, { status: 400 });
  }

  const err = validateGoalInput(body, true);
  if (err) return Response.json({ error: err }, { status: 400 });

  try {
    const db = getDb();
    const existing = db.prepare('SELECT * FROM goals WHERE id = ?').get(params.id);
    if (!existing) return Response.json({ error: 'Not found' }, { status: 404 });

    const fields = [];
    const values = [];
    if (body.title !== undefined) { fields.push('title = ?'); values.push(body.title.trim()); }
    if (body.why !== undefined) { fields.push('why = ?'); values.push(String(body.why || '').trim()); }
    if (body.horizon !== undefined) { fields.push('horizon = ?'); values.push(body.horizon); }
    if (body.status !== undefined) { fields.push('status = ?'); values.push(body.status); }
    if (body.progress !== undefined) {
      fields.push('progress = ?');
      values.push(Math.max(0, Math.min(100, Math.round(Number(body.progress) || 0))));
    }
    if (body.linked_project_ids !== undefined) {
      fields.push('linked_project_ids = ?');
      values.push(JSON.stringify(parseProjectIds(body.linked_project_ids)));
    }
    if (body.notes !== undefined) { fields.push('notes = ?'); values.push(String(body.notes || '').trim()); }

    if (fields.length > 0) {
      fields.push("updated_at = datetime('now')");
      values.push(params.id);
      db.prepare(`UPDATE goals SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }

    const updated = getGoalById(db, params.id);
    return Response.json(updated, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

// DELETE /api/goals/[id]
export async function DELETE(_request, { params }) {
  try {
    const db = getDb();
    const res = db.prepare('DELETE FROM goals WHERE id = ?').run(params.id);
    if (res.changes === 0) return Response.json({ error: 'Not found' }, { status: 404 });
    return Response.json({ deleted: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
