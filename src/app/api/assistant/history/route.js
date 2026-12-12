export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import {
  normalizeSessionKey,
  getSessionMessages,
  deleteSession,
  defaultSessionTitle,
} from '@/lib/assistant';

// GET /api/assistant/history?sessionKey=hub:main
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionKey = normalizeSessionKey(searchParams.get('sessionKey'));
    const limit = searchParams.get('limit') || 100;
    const db = getDb();
    const session = db.prepare('SELECT * FROM assistant_sessions WHERE session_key = ?').get(sessionKey);
    const messages = getSessionMessages(db, sessionKey, limit);
    return Response.json(
      {
        session: session || {
          session_key: sessionKey,
          title: defaultSessionTitle(sessionKey),
          context_type: sessionKey === 'hub:main' ? 'main' : '',
          context_id: '',
        },
        messages,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

// DELETE /api/assistant/history?sessionKey=hub:todo:1
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionKey = normalizeSessionKey(searchParams.get('sessionKey'));
    const db = getDb();
    deleteSession(db, sessionKey);
    return Response.json({ deleted: true, sessionKey }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
