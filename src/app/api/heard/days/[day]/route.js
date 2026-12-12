export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import {
  MAX_HEARD_BYTES,
  isValidDay,
  checkHeardAuth,
  validateHeardDay,
  upsertHeardDay,
  getHeardDay,
  deleteHeardDay,
} from '@/lib/heard';

// GET /api/heard/days/[day] - ganzer HeardDay
export async function GET(_request, { params }) {
  const { day } = params;
  if (!isValidDay(day)) {
    return Response.json({ error: 'Ungültiges Datum (erwartet YYYY-MM-DD)' }, { status: 400 });
  }
  try {
    const db = getDb();
    const data = getHeardDay(db, day);
    if (!data) {
      return Response.json({ error: 'Tag nicht gefunden' }, { status: 404 });
    }
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

// PUT /api/heard/days/[day] - ersetzt den Tag komplett (idempotent, max 5 MB, optional HEARD_TOKEN)
export async function PUT(request, { params }) {
  if (!checkHeardAuth(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { day } = params;
  if (!isValidDay(day)) {
    return Response.json({ error: 'Ungültiges Datum im Pfad (erwartet YYYY-MM-DD)' }, { status: 400 });
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_HEARD_BYTES) {
    return Response.json({ error: 'Payload zu groß (max. 5 MB)' }, { status: 413 });
  }

  let raw;
  try {
    raw = await request.text();
  } catch {
    return Response.json({ error: 'Request-Body konnte nicht gelesen werden' }, { status: 400 });
  }

  if (Buffer.byteLength(raw, 'utf8') > MAX_HEARD_BYTES) {
    return Response.json({ error: 'Payload zu groß (max. 5 MB)' }, { status: 413 });
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'Ungültiges JSON' }, { status: 400 });
  }

  const err = validateHeardDay(body, day);
  if (err) {
    return Response.json({ error: err }, { status: 400 });
  }

  try {
    const db = getDb();
    const res = upsertHeardDay(db, body);
    return Response.json(res, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

// DELETE /api/heard/days/[day] - Tag komplett loeschen
export async function DELETE(_request, { params }) {
  const { day } = params;
  if (!isValidDay(day)) {
    return Response.json({ error: 'Ungültiges Datum (erwartet YYYY-MM-DD)' }, { status: 400 });
  }
  try {
    const db = getDb();
    const deleted = deleteHeardDay(db, day);
    if (!deleted) {
      return Response.json({ error: 'Tag nicht gefunden' }, { status: 404 });
    }
    return Response.json({ deleted: true, day }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}
