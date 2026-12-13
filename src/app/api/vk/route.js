export const dynamic = 'force-dynamic';
import { getHubBase, getSiteConfig } from '@/lib/siteConfig';

// GET /api/vk - Proxy for ${HUB_BASE}/<kanban.file> (Vibe-Kanban-Export, Host schreibt jede Minute)
// Cache 30 s, stale = true when generated is older than 5 min.
const CACHE_TTL_MS = 30 * 1000;
const STALE_AFTER_SEC = 5 * 60;
const STATUSES = ['todo', 'inprogress', 'inreview', 'done', 'cancelled'];

let cache = { key: null, fetchedAt: 0, data: null };

const NO_STORE = { 'Cache-Control': 'no-store' };

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

function counts(c) {
  const out = {};
  for (const s of STATUSES) out[s] = num(c?.[s]);
  return out;
}

const str = v => (typeof v === 'string' ? v : null);
const arr = v => (Array.isArray(v) ? v : []);

// Nur bekannte Felder durchreichen.
function sanitize(d) {
  return {
    generated: str(d.generated),
    url: str(d.url),
    counts: counts(d.counts),
    projects: arr(d.projects).map(p => ({ name: str(p?.name) || '', counts: counts(p?.counts) })),
    needs_input: arr(d.needs_input).map(t => ({
      title: str(t?.title) || '', project: str(t?.project), status: str(t?.status), updated: str(t?.updated),
    })),
    running: arr(d.running).map(t => ({
      title: str(t?.title) || '', project: str(t?.project), agent: str(t?.agent), started: str(t?.started),
    })),
    recent_done: arr(d.recent_done).map(t => ({
      title: str(t?.title) || '', project: str(t?.project), finished: str(t?.finished),
    })),
  };
}

function withStale(data) {
  const gen = data?.generated ? Date.parse(data.generated) : NaN;
  const stale = Number.isNaN(gen) ? true : (Date.now() - gen) / 1000 > STALE_AFTER_SEC;
  return { ...data, stale };
}

export async function GET(request) {
  const hubBase = getHubBase();
  const file = getSiteConfig().kanban?.file || 'vk.json';
  const { searchParams } = new URL(request.url);
  const bypass = searchParams.get('refresh') === '1';

  if (!hubBase) {
    return Response.json({ error: 'Kanban-Feed nicht konfiguriert' }, { status: 502, headers: NO_STORE });
  }

  const cacheKey = `${hubBase}/${file}`;
  const now = Date.now();
  if (!bypass && cache.data && cache.key === cacheKey && now - cache.fetchedAt < CACHE_TTL_MS) {
    return Response.json(withStale(cache.data), { headers: NO_STORE });
  }

  try {
    const r = await fetch(`${cacheKey}?t=${now}`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
    const raw = await r.json();
    if (!raw || typeof raw !== 'object' || !raw.counts || typeof raw.counts !== 'object') {
      throw new Error(`${file}: ungültiges Format`);
    }
    const data = sanitize(raw);
    cache = { key: cacheKey, fetchedAt: now, data };
    return Response.json(withStale(data), { headers: NO_STORE });
  } catch (e) {
    return Response.json(
      { error: String(e?.message || e || `${file} nicht erreichbar`) },
      { status: 502, headers: NO_STORE }
    );
  }
}
