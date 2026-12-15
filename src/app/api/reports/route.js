export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { buildSourceCounts, fetchReportsFeed, getReadMap } from '@/lib/reports';

const NO_STORE = { 'Cache-Control': 'no-store' };

// GET /api/reports - List reports without markdown body, enriched with SQLite read status.
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const bypassCache = searchParams.get('refresh') === '1';

  try {
    const feed = await fetchReportsFeed({ bypassCache });
    const db = getDb();
    const readMap = getReadMap(db);

    const reports = feed.reports.map(({ markdown: _markdown, ...meta }) => {
      const readAt = readMap.get(meta.id) ?? null;
      return {
        ...meta,
        read: readMap.has(meta.id),
        read_at: readAt,
      };
    });

    const unreadCount = reports.reduce((acc, r) => acc + (r.read ? 0 : 1), 0);
    const sources = buildSourceCounts(feed.sources, reports);

    return Response.json(
      {
        generated: feed.generated,
        total: reports.length,
        unread_count: unreadCount,
        sources,
        reports,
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
