export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { fetchReportsFeed, getReadState, isValidReportId } from '@/lib/reports';

const NO_STORE = { 'Cache-Control': 'no-store' };

// GET /api/reports/[id] - Single report including full markdown and read status.
export async function GET(request, { params }) {
  const id = decodeURIComponent(String(params?.id || '')).trim();
  if (!isValidReportId(id)) {
    return Response.json({ error: 'Ungültige Report-ID' }, { status: 400, headers: NO_STORE });
  }

  const { searchParams } = new URL(request.url);
  const bypassCache = searchParams.get('refresh') === '1';

  try {
    const feed = await fetchReportsFeed({ bypassCache });
    const report = feed.reports.find(r => r.id === id);
    if (!report) {
      return Response.json({ error: 'Report nicht gefunden' }, { status: 404, headers: NO_STORE });
    }

    const db = getDb();
    const state = getReadState(db, report.id);

    return Response.json(
      {
        ...report,
        read: state.read,
        read_at: state.read_at,
      },
      { headers: NO_STORE }
    );
  } catch (e) {
    return Response.json(
      { error: String(e?.message || e || 'Reports nicht erreichbar') },
      { status: e?.status || 502, headers: NO_STORE }
    );
  }
}
