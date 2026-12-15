export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { isValidReportId, markReportRead, markReportUnread } from '@/lib/reports';

const NO_STORE = { 'Cache-Control': 'no-store' };

// POST /api/reports/[id]/read - Mark report as read.
export async function POST(_request, { params }) {
  const id = decodeURIComponent(String(params?.id || '')).trim();
  if (!isValidReportId(id)) {
    return Response.json({ error: 'Ungültige Report-ID' }, { status: 400, headers: NO_STORE });
  }
  try {
    const db = getDb();
    const result = markReportRead(db, id);
    return Response.json({ ok: true, ...result }, { headers: NO_STORE });
  } catch (e) {
    return Response.json(
      { error: String(e?.message || e || 'Lesestatus konnte nicht gespeichert werden') },
      { status: 500, headers: NO_STORE }
    );
  }
}

// DELETE /api/reports/[id]/read - Mark report as unread.
export async function DELETE(_request, { params }) {
  const id = decodeURIComponent(String(params?.id || '')).trim();
  if (!isValidReportId(id)) {
    return Response.json({ error: 'Ungültige Report-ID' }, { status: 400, headers: NO_STORE });
  }
  try {
    const db = getDb();
    const result = markReportUnread(db, id);
    return Response.json({ ok: true, ...result }, { headers: NO_STORE });
  } catch (e) {
    return Response.json(
      { error: String(e?.message || e || 'Lesestatus konnte nicht zurückgesetzt werden') },
      { status: 500, headers: NO_STORE }
    );
  }
}
