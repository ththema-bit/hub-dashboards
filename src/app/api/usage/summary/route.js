export const dynamic = 'force-dynamic';
import { getUsageSummary } from '@/lib/usage';

// GET /api/usage/summary?days=7 - JSON usage summary for /usage page and agents
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const days = searchParams.get('days') || '7';
    const includeTraffic = searchParams.get('traffic') !== '0';
    const data = await getUsageSummary({ days, includeTraffic });
    return Response.json(data, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    return Response.json(
      { error: String(e?.message || e || 'Fehler beim Laden der Nutzungsdaten') },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
