export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { getAssistantConfig } from '@/lib/siteConfig';
import { listSessions } from '@/lib/assistant';

// GET /api/assistant/sessions - lists recent assistant sessions and public agent info
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = searchParams.get('limit') || 30;
    const db = getDb();
    const cfg = getAssistantConfig();
    const sessions = listSessions(db, limit);
    return Response.json(
      {
        assistant: {
          name: cfg.name,
          model: cfg.model,
          configured: Boolean(cfg.baseUrl),
        },
        sessions,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
