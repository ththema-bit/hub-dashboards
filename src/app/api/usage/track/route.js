export const dynamic = 'force-dynamic';
import { detectClient, recordUsageEvents } from '@/lib/usage';

// POST /api/usage/track - Accepts single event or { events: [...] } from navigator.sendBeacon
export async function POST(request) {
  try {
    const text = await request.text();
    if (!text || text.length > 65536) {
      return Response.json({ ok: false, error: 'Ungültige Nutzlast' }, { status: 400 });
    }
    const body = JSON.parse(text);
    const events = Array.isArray(body?.events) ? body.events : (body && typeof body === 'object' ? [body] : []);
    if (!events.length) {
      return Response.json({ ok: true, accepted: 0 }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const client = detectClient(request.headers.get('user-agent'));
    const accepted = recordUsageEvents(events, client);
    return Response.json({ ok: true, accepted }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json(
      { ok: false, error: String(e?.message || 'Fehler beim Speichern') },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
