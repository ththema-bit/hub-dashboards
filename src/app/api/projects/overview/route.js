export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { buildOverview } from '@/lib/projects';
import { listGoals } from '@/lib/goals';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

// GET /api/projects/overview - alle Projekte inkl. ihrer Todos in einem Aufruf
// (fuer die Projects-Seite und das Widget).
//   ?status=active        nur Projekte mit diesem Status
//   ?archived=1           archivierte Todos mitliefern (Standard: ausgeblendet)
// Antwort: { projects: [{ ...projekt, todos: [...], todo_count, done_count, open_count, hot_count,
//            progress_auto, progress_effective }], unassigned: [todos ohne Projekt], totals, generated_at }
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const withArchived = searchParams.get('archived') === '1';

    const db = getDb();
    const projectRows = status
      ? db.prepare('SELECT * FROM projects WHERE status = ?').all(status)
      : db.prepare('SELECT * FROM projects').all();
    const todoRows = withArchived
      ? db.prepare('SELECT * FROM todos').all()
      : db.prepare("SELECT * FROM todos WHERE status != 'archived'").all();

    let todos = todoRows;
    if (status) {
      // bei Statusfilter nur Todos der gelieferten Projekte + die ohne (existierendes) Projekt
      const shown = new Set(projectRows.map(p => p.id));
      const all = new Set(db.prepare('SELECT id FROM projects').all().map(p => p.id));
      todos = todoRows.filter(t => t.project_id == null || shown.has(t.project_id) || !all.has(t.project_id));
    }

    const overview = buildOverview(projectRows, todos);
    const goals = listGoals(db);
    const goalsByProject = new Map();
    for (const g of goals) {
      for (const pid of g.linked_project_ids || []) {
        if (!goalsByProject.has(pid)) goalsByProject.set(pid, []);
        goalsByProject.get(pid).push({
          id: g.id,
          title: g.title,
          horizon: g.horizon,
          status: g.status,
          progress: g.progress,
        });
      }
    }
    const projectsWithGoals = overview.projects.map(p => ({
      ...p,
      linked_goals: goalsByProject.get(p.id) || [],
    }));

    return json({
      ...overview,
      projects: projectsWithGoals,
      goals,
      generated_at: new Date().toISOString(),
    });
  } catch (e) {
    return json({ error: String(e.message || e) }, 500);
  }
}
