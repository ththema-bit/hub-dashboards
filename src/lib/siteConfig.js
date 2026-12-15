import fs from 'fs';
import path from 'path';

const DEFAULTS = {
  site: {
    title: 'Homelab Hub',
    description: 'Self-hosted homelab dashboard',
    brandName: 'Cockpit',
    brandBadge: 'Lab',
    ownerName: '',
  },
  docsUrl: '',
  assistant: {
    name: 'Assistant',
    baseUrl: 'http://192.0.2.10:8643/v1',
    keyEnv: 'ASSISTANT_API_KEY',
    model: 'assistant',
  },
  collect: {
    retentionDays: 0,
    allowOsmTiles: false,
    places: [],
  },
  urls: {
    hubBase: 'http://192.0.2.10',
    prometheusUrl: 'http://192.0.2.10:9090',
    externalHubUrl: '',
    externalHubLabel: 'Web-Hub',
    externalHubHostLabel: '',
    agentDashboardUrl: '',
    agentDashboardName: 'Agent-Dashboard',
    agentCronLabel: 'Agent-Cron',
    publicDomainLabel: 'Public',
    publicStatusFile: 'public-services.json',
    calendarSubtitle: 'CalDAV · Nur lesen',
  },
  kanban: {
    name: 'Vibe Kanban',
    url: '',
    file: 'vk.json',
    needsInputLabel: 'Wartet auf dich',
  },
  reports: {
    file: 'reports.json',
  },
  hub: {
    netmap: {},
    footerHostLabel: 'Hub-Host',
  },
  nav: {
    hubMeta: 'Öffentliche & LAN-Dienste',
    aiMeta: 'Agents, Tools & GPU',
    docsLabel: 'Docs',
    docsMeta: 'Lab-Doku & Bibliothek',
  },
  home: {
    quickLinks: [],
    gpuSectionTitle: 'Server GPUs',
    serviceLabels: {},
  },
  ops: {
    primaryHostLabel: 'Server',
    serverSubtitle: 'Server · Nodes · Storage · jede Minute vom Host geprüft',
    gpu2ComfyDesc: 'Bilder & Videos (ComfyUI-Workflows)',
    gpu2WorkerDesc: 'Lokales LLM für das Gateway-Modell „worker“',
    gpu2TurboLabel: 'GPU-Turbo',
    logSources: [
      { key: 'manual', label: 'Manuell', tag: '' },
      { key: 'agent', label: 'Agent', tag: 'acc' },
      { key: 'system', label: 'System', tag: 'acc2' },
    ],
  },
  ai: {
    agents: [],
    agentsNote: '',
    webTools: [],
    pcLauncher: {
      enabled: false,
      scheme: 'labai',
      disabledHint: 'Diese Starter öffnen Programme direkt auf dem Desktop-PC und sind auf diesem Gerät deaktiviert.',
      note: '',
      tools: [],
    },
  },
  lab: {
    thresholds: {
      gpuTempWarn: 80,
      cpuTempWarn: 85,
      diskPctWarn: 90,
    },
    hosts: [],
    router: {
      natSrcRegex: '192[.]0[.]2[.].*|198[.]51[.]100[.].*|203[.]0[.]113[.].*',
      wanIfaces: [],
      subnetIfaces: [],
    },
    knownIpNames: {},
  },
  pc: {
    name: 'Desktop-PC',
    promHost: 'desktop-pc',
    promJob: '',
    hwJob: '',
    thresholds: {
      cpuTempWarn: 85,
      cpuTempCrit: 92,
      gpuHotspotWarn: 90,
      gpuHotspotCrit: 100,
      ssdTempWarn: 65,
      diskFreePctWarn: 10,
    },
  },
};

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function deepMerge(base, override) {
  if (!isPlainObject(override)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(override)) {
    if (v === undefined) continue;
    if (isPlainObject(base[k]) && isPlainObject(v)) {
      out[k] = deepMerge(base[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

const warnedMissing = new Set();
let cache = { filePath: null, mtimeMs: -1, config: null };

function resolveConfigFile() {
  const cwd = process.cwd();
  const envPath = process.env.SITE_CONFIG ? String(process.env.SITE_CONFIG).trim() : '';
  const primary = envPath
    ? (path.isAbsolute(envPath) ? envPath : path.resolve(cwd, envPath))
    : path.join(cwd, 'config', 'site.json');
  const fallback = path.join(cwd, 'config', 'site.example.json');

  if (fs.existsSync(primary)) {
    return { filePath: primary, isFallback: false };
  }

  if (!warnedMissing.has(primary)) {
    warnedMissing.add(primary);
    console.warn(
      `[siteConfig] Config file not found at ${primary}; falling back to ${fallback}`
    );
  }

  if (fs.existsSync(fallback)) {
    return { filePath: fallback, isFallback: true };
  }

  return { filePath: null, isFallback: true };
}

function normalizeConfig(raw) {
  const merged = deepMerge(DEFAULTS, raw);
  // Support both top-level docsUrl and urls.docsUrl
  const docsUrl = String(merged.docsUrl || merged.urls?.docsUrl || '').trim();
  merged.docsUrl = docsUrl;
  merged.urls = {
    ...merged.urls,
    docsUrl,
    hubBase: String(merged.urls?.hubBase || '').replace(/\/+$/, ''),
    prometheusUrl: String(merged.urls?.prometheusUrl || '').replace(/\/+$/, ''),
    agentDashboardUrl: String(merged.urls?.agentDashboardUrl || '').replace(/\/+$/, ''),
  };
  merged.kanban = {
    name: String(merged.kanban?.name || 'Vibe Kanban').trim() || 'Vibe Kanban',
    url: String(merged.kanban?.url || '').trim().replace(/\/+$/, ''),
    file: String(merged.kanban?.file || 'vk.json').trim().replace(/^\/+/, '') || 'vk.json',
    needsInputLabel: String(merged.kanban?.needsInputLabel || 'Wartet auf dich').trim() || 'Wartet auf dich',
  };
  merged.reports = {
    file: String(merged.reports?.file || 'reports.json').trim().replace(/^\/+/, '') || 'reports.json',
  };
  merged.assistant = {
    name: String(merged.assistant?.name || 'Assistant').trim() || 'Assistant',
    baseUrl: String(merged.assistant?.baseUrl || '').trim().replace(/\/+$/, ''),
    keyEnv: String(merged.assistant?.keyEnv || 'ASSISTANT_API_KEY').trim() || 'ASSISTANT_API_KEY',
    model: String(merged.assistant?.model || 'assistant').trim() || 'assistant',
  };
  merged.collect = {
    retentionDays: Math.max(0, Number(merged.collect?.retentionDays) || 0),
    allowOsmTiles: Boolean(merged.collect?.allowOsmTiles),
    places: Array.isArray(merged.collect?.places) ? merged.collect.places : [],
  };
  const winHost = (Array.isArray(merged.lab?.hosts) ? merged.lab.hosts : []).find((h) => h.type === 'windows');
  const rawPc = raw?.pc || {};
  const pcPromHost = String(rawPc.promHost || winHost?.promHost || winHost?.id || merged.pc?.promHost || 'desktop-pc').trim();
  const pcName = String(rawPc.name || winHost?.name || merged.pc?.name || 'Desktop-PC').trim() || 'Desktop-PC';
  const pcPromJob = String(rawPc.promJob || winHost?.promJob || pcPromHost).trim();
  const pcHwJob = String(rawPc.hwJob || `${pcPromHost}_hw`).trim();
  const pcThresholds = {
    cpuTempWarn: Number(merged.pc?.thresholds?.cpuTempWarn) || 85,
    cpuTempCrit: Number(merged.pc?.thresholds?.cpuTempCrit) || 92,
    gpuHotspotWarn: Number(merged.pc?.thresholds?.gpuHotspotWarn) || 90,
    gpuHotspotCrit: Number(merged.pc?.thresholds?.gpuHotspotCrit) || 100,
    ssdTempWarn: Number(merged.pc?.thresholds?.ssdTempWarn) || 65,
    diskFreePctWarn: Number(merged.pc?.thresholds?.diskFreePctWarn) || 10,
  };
  merged.pc = {
    name: pcName,
    promHost: pcPromHost,
    promJob: pcPromJob,
    hwJob: pcHwJob,
    thresholds: pcThresholds,
  };
  return merged;
}

export function getSiteConfig() {
  const { filePath } = resolveConfigFile();
  if (!filePath) {
    return normalizeConfig({});
  }

  try {
    const stat = fs.statSync(filePath);
    if (cache.config && cache.filePath === filePath && cache.mtimeMs === stat.mtimeMs) {
      return cache.config;
    }
    const rawText = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(rawText);
    const config = normalizeConfig(parsed);
    cache = { filePath, mtimeMs: stat.mtimeMs, config };
    return config;
  } catch (err) {
    console.warn(`[siteConfig] Failed to load ${filePath}: ${err?.message || err}`);
    return normalizeConfig({});
  }
}

export function getPublicSiteConfig() {
  const cfg = getSiteConfig();
  const assistantName = String(process.env.ASSISTANT_NAME || cfg.assistant?.name || 'Assistant').trim() || 'Assistant';
  const assistantModel = String(process.env.ASSISTANT_MODEL || cfg.assistant?.model || 'assistant').trim() || 'assistant';
  const assistantBaseUrl = String(process.env.ASSISTANT_BASE_URL || cfg.assistant?.baseUrl || '').trim();
  return {
    site: cfg.site,
    docsUrl: cfg.docsUrl,
    assistant: {
      name: assistantName,
      model: assistantModel,
      configured: Boolean(assistantBaseUrl),
    },
    collect: {
      allowOsmTiles: Boolean(cfg.collect?.allowOsmTiles),
    },
    urls: {
      docsUrl: cfg.docsUrl,
      externalHubUrl: cfg.urls.externalHubUrl,
      externalHubLabel: cfg.urls.externalHubLabel,
      externalHubHostLabel: cfg.urls.externalHubHostLabel,
      agentDashboardUrl: cfg.urls.agentDashboardUrl,
      agentDashboardName: cfg.urls.agentDashboardName,
      agentCronLabel: cfg.urls.agentCronLabel,
      publicDomainLabel: cfg.urls.publicDomainLabel,
      calendarSubtitle: cfg.urls.calendarSubtitle,
    },
    hub: {
      footerHostLabel: cfg.hub.footerHostLabel,
    },
    kanban: {
      name: cfg.kanban.name,
      url: cfg.kanban.url,
      needsInputLabel: cfg.kanban.needsInputLabel,
    },
    nav: cfg.nav,
    home: cfg.home,
    ops: cfg.ops,
    ai: cfg.ai,
    lab: {
      thresholds: cfg.lab.thresholds,
      hosts: (cfg.lab.hosts || []).map(h => ({
        id: h.id,
        name: h.name,
        role: h.role,
        type: h.type,
        optional: !!h.optional,
      })),
    },
    pc: {
      name: cfg.pc.name,
      thresholds: cfg.pc.thresholds,
    },
  };
}

export function getHubBase() {
  const cfg = getSiteConfig();
  return (process.env.HUB_BASE || cfg.urls.hubBase || '').replace(/\/+$/, '');
}

export function getPrometheusBase() {
  const cfg = getSiteConfig();
  return (process.env.PROMETHEUS_URL || cfg.urls.prometheusUrl || '').replace(/\/+$/, '');
}

export function getDocsUrl() {
  return getSiteConfig().docsUrl || '';
}

export function getAssistantConfig() {
  const cfg = getSiteConfig();
  const keyEnv = cfg.assistant?.keyEnv || 'ASSISTANT_API_KEY';
  const baseUrl = String(process.env.ASSISTANT_BASE_URL || cfg.assistant?.baseUrl || '')
    .trim()
    .replace(/\/+$/, '');
  const apiKey = String(process.env[keyEnv] || process.env.ASSISTANT_API_KEY || '').trim();
  const model = String(process.env.ASSISTANT_MODEL || cfg.assistant?.model || 'assistant').trim() || 'assistant';
  const name = String(process.env.ASSISTANT_NAME || cfg.assistant?.name || 'Assistant').trim() || 'Assistant';
  return { name, baseUrl, keyEnv, apiKey, model };
}

export function getCollectConfig() {
  const cfg = getSiteConfig();
  const envDays = process.env.COLLECT_RETENTION_DAYS;
  const retentionDays = envDays !== undefined && envDays !== ''
    ? Math.max(0, Number(envDays) || 0)
    : Math.max(0, Number(cfg.collect?.retentionDays) || 0);
  return {
    retentionDays,
    allowOsmTiles: Boolean(cfg.collect?.allowOsmTiles),
    places: Array.isArray(cfg.collect?.places) ? cfg.collect.places : [],
  };
}
