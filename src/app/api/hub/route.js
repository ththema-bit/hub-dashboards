export const dynamic = 'force-dynamic';
import { readSvcAllow, svcKey } from '@/lib/svc-file';
import { getHubBase, getSiteConfig } from '@/lib/siteConfig';

// GET /api/hub - Service list from the external web hub (services.json + status.json)
function mapUrl(u, netmap) {
  for (const [from, to] of Object.entries(netmap || {})) {
    if (u.includes(`//${from}`)) return u.replace(`//${from}`, `//${to}`);
  }
  return u;
}

async function getJson(base, filePath) {
  const r = await fetch(`${base}/${filePath}?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`${filePath}: HTTP ${r.status}`);
  return r.json();
}

export async function GET() {
  try {
    const hubBase = getHubBase();
    if (!hubBase) throw new Error('HUB_BASE / urls.hubBase nicht konfiguriert');
    const netmap = getSiteConfig().hub?.netmap || {};
    const [services, status] = await Promise.all([
      getJson(hubBase, 'services.json'),
      getJson(hubBase, 'status.json').catch(() => ({})),
    ]);
    const results = status.results || {};
    // Start/restart button: only for host:port from the allowlist (data/svc-allowlist.json, written by host)
    const allow = readSvcAllow();
    const ctl = u => { const s = allow.get(svcKey(u)); return s ? { key: s.key, actions: s.actions || [] } : null; };
    const groups = (services.groups || []).map(g => ({
      id: g.id,
      name: g.name,
      items: (g.items || []).map(it => {
        const st = results[it.check || it.url] || {};
        return {
          name: it.name,
          desc: it.desc || '',
          url: mapUrl(it.url, netmap),
          orig: it.url,
          alt: it.alt || null,
          host: it.host || '',
          icon: it.icon || 'grid',
          up: st.up ?? null,
          code: st.code ?? null,
          ms: st.ms ?? null,
          auto: false,
          ctl: ctl(it.url),
        };
      }),
    }));
    // Sort auto-discovered services into matching group or extra group
    const known = new Set(groups.flatMap(g => g.items.map(i => i.orig)));
    const extra = { id: 'auto', name: 'Automatisch gefunden', items: [] };
    for (const d of status.discovered || []) {
      if (known.has(d.url) || !d.lan) continue;
      const item = {
        name: d.name || d.title || `${d.host} :${d.port}`,
        desc: d.desc || d.title || 'automatisch gefunden',
        url: mapUrl(d.url, netmap),
        orig: d.url,
        alt: null,
        host: d.host,
        icon: d.icon || 'grid',
        up: true,
        code: null,
        ms: null,
        auto: true,
        ctl: ctl(d.url),
      };
      const g = d.group && groups.find(x => x.id === d.group || x.name.toLowerCase().includes(String(d.group).toLowerCase()));
      (g || extra).items.push(item);
    }
    if (extra.items.length) groups.push(extra);
    return Response.json({ checked: status.checked ? status.checked * 1000 : null, groups }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: String(e.message || e), groups: [] }, { status: 502 });
  }
}
