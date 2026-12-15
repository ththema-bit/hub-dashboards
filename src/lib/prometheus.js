// Prometheus client + metric aggregation for the Lab dashboard (/api/lab & /api/lab/range)
// No free PromQL interpolation from user inputs: all queries are built solely from server-side siteConfig.
import { getPrometheusBase, getSiteConfig } from '@/lib/siteConfig';

const LAB_CACHE_TTL_MS = 10 * 1000;
const RANGE_CACHE_TTL_MS = 15 * 1000;

let labCache = { key: null, fetchedAt: 0, data: null };
const rangeCache = new Map(); // key -> { fetchedAt, data }

export const ALLOWED_RANGES = {
  '1h': { label: '1 Std.', seconds: 3600, step: 30 },
  '24h': { label: '24 Std.', seconds: 86400, step: 300 },
  '7d': { label: '7 Tage', seconds: 604800, step: 1800 },
};

// Multi-series chart palette (CSS token keys mapped in UI)
const SERIES_PALETTE = ['acc2', 'acc', 'warn', 'txt2', 'down'];

function escPromLabel(val) {
  return String(val ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function escPromRegex(val) {
  return String(val ?? '').replace(/[.*+?^${}()|[\]\\]/g, (ch) => (ch === '.' ? '[.]' : `\\${ch}`));
}

export function getPrometheusUrl() {
  return getPrometheusBase();
}

function getLabConfig() {
  const cfg = getSiteConfig();
  const lab = cfg.lab || {};
  const thresholds = {
    gpuTempWarn: 80,
    cpuTempWarn: 85,
    diskPctWarn: 90,
    ...(lab.thresholds || {}),
  };
  const hosts = Array.isArray(lab.hosts) ? lab.hosts : [];
  const router = {
    natSrcRegex: lab.router?.natSrcRegex || '192[.]0[.]2[.].*|198[.]51[.]100[.].*|203[.]0[.]113[.].*',
    wanIfaces: Array.isArray(lab.router?.wanIfaces) ? lab.router.wanIfaces : [],
    subnetIfaces: Array.isArray(lab.router?.subnetIfaces) ? lab.router.subnetIfaces : [],
  };
  const knownIpNames = lab.knownIpNames || {};
  return { thresholds, hosts, router, knownIpNames };
}

function metricsForHostType(type) {
  switch (type) {
    case 'gpu_server':
      return [
        { key: 'gpu_temp', label: 'GPU Temp' },
        { key: 'gpu_util', label: 'GPU Last' },
        { key: 'gpu_vram', label: 'GPU VRAM' },
        { key: 'gpu_power', label: 'GPU Watt' },
        { key: 'cpu', label: 'CPU' },
        { key: 'ram', label: 'RAM' },
        { key: 'temp', label: 'CPU Temp' },
        { key: 'net', label: 'Netz' },
      ];
    case 'router':
      return [
        { key: 'wan', label: 'WAN' },
        { key: 'subnets', label: 'Subnetze' },
        { key: 'cpu', label: 'CPU' },
        { key: 'ram', label: 'RAM' },
        { key: 'temp', label: 'Temp' },
      ];
    case 'windows':
      return [
        { key: 'cpu', label: 'CPU' },
        { key: 'ram', label: 'RAM' },
        { key: 'temp', label: 'CPU Temp' },
        { key: 'gpu_temp', label: 'GPU Temp' },
        { key: 'gpu_util', label: 'GPU Last' },
        { key: 'power', label: 'Watt' },
      ];
    default:
      return [
        { key: 'cpu', label: 'CPU' },
        { key: 'ram', label: 'RAM' },
        { key: 'load', label: 'Load' },
        { key: 'temp', label: 'Temp' },
        { key: 'net', label: 'Netz' },
      ];
  }
}

async function promFetchJson(apiPath, timeoutMs = 4500) {
  const base = getPrometheusUrl();
  if (!base) {
    throw new Error('PROMETHEUS_URL / urls.prometheusUrl nicht konfiguriert');
  }
  const r = await fetch(`${base}${apiPath}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) {
    throw new Error(`Prometheus HTTP ${r.status}`);
  }
  const j = await r.json();
  if (j.status !== 'success') {
    throw new Error(j.error || 'Prometheus-Antwort ungültig');
  }
  return j.data;
}

export async function promQuery(query, timeoutMs = 4500) {
  const params = new URLSearchParams({ query });
  const data = await promFetchJson(`/api/v1/query?${params.toString()}`, timeoutMs);
  return Array.isArray(data?.result) ? data.result : [];
}

export async function promQueryRange(query, start, end, step, timeoutMs = 5500) {
  const params = new URLSearchParams({
    query,
    start: String(Math.floor(start)),
    end: String(Math.floor(end)),
    step: String(step),
  });
  const data = await promFetchJson(`/api/v1/query_range?${params.toString()}`, timeoutMs);
  return Array.isArray(data?.result) ? data.result : [];
}

export async function promTargets(timeoutMs = 4500) {
  const data = await promFetchJson('/api/v1/targets', timeoutMs);
  return Array.isArray(data?.activeTargets) ? data.activeTargets : [];
}

function numVal(item) {
  if (!item?.value || item.value.length < 2) return null;
  const n = Number(item.value[1]);
  return Number.isFinite(n) ? n : null;
}

function round(v, digits = 1) {
  if (v == null || !Number.isFinite(v)) return null;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

function byHostMap(results) {
  const m = new Map();
  for (const r of results) {
    const h = r.metric?.host;
    const v = numVal(r);
    if (h && v != null) m.set(h, v);
  }
  return m;
}

function shortenGpuName(name) {
  if (!name) return 'GPU';
  return name.replace(/^NVIDIA\s+GeForce\s+/i, '').replace(/^NVIDIA\s+/i, '').trim();
}

function buildTemperatures(host, hwmonTemps, hwmonLabels, thermalTemps, thresholds) {
  const labelMap = new Map();
  for (const r of hwmonLabels) {
    if (r.metric?.host !== host) continue;
    labelMap.set(`${r.metric.chip}|${r.metric.sensor}`, r.metric.label || '');
  }

  const readings = [];
  let cpuPackage = null;
  let coreMax = null;
  let nvmeTemp = null;
  let systemTemp = null;
  let pchTemp = null;
  let wifiTemp = null;

  for (const r of hwmonTemps) {
    if (r.metric?.host !== host) continue;
    const v = numVal(r);
    if (v == null || v <= 1 || v > 130) continue;
    const chip = r.metric.chip || '';
    const sensor = r.metric.sensor || '';
    const rawLabel = labelMap.get(`${chip}|${sensor}`) || '';

    if (chip.includes('coretemp')) {
      if (rawLabel.toLowerCase().includes('package') || sensor === 'temp1') {
        cpuPackage = cpuPackage == null ? v : Math.max(cpuPackage, v);
      } else {
        coreMax = coreMax == null ? v : Math.max(coreMax, v);
      }
    } else if (chip.includes('nvme')) {
      if (rawLabel.toLowerCase() === 'composite' || sensor === 'temp1') {
        nvmeTemp = nvmeTemp == null ? v : Math.max(nvmeTemp, v);
      }
    } else if (chip.includes('nct67')) {
      if (rawLabel === 'SYSTIN') systemTemp = v;
    }
  }

  for (const r of thermalTemps) {
    if (r.metric?.host !== host) continue;
    const v = numVal(r);
    if (v == null || v <= 1 || v > 130) continue;
    const type = r.metric.type || '';
    if (type.includes('x86_pkg_temp') && cpuPackage == null) {
      cpuPackage = v;
    } else if (type.includes('pch_')) {
      pchTemp = v;
    } else if (type.includes('iwlwifi')) {
      wifiTemp = v;
    } else if (type === 'acpitz' && systemTemp == null) {
      systemTemp = v;
    }
  }

  if (cpuPackage != null) {
    readings.push({ label: 'CPU Package', value: round(cpuPackage, 1), kind: 'cpu', warn: cpuPackage > thresholds.cpuTempWarn });
  } else if (coreMax != null) {
    readings.push({ label: 'CPU', value: round(coreMax, 1), kind: 'cpu', warn: coreMax > thresholds.cpuTempWarn });
  }
  if (coreMax != null && cpuPackage != null) {
    readings.push({ label: 'CPU Kerne max', value: round(coreMax, 1), kind: 'cpu', warn: coreMax > thresholds.cpuTempWarn });
  }
  if (nvmeTemp != null) {
    readings.push({ label: 'NVMe SSD', value: round(nvmeTemp, 1), kind: 'disk', warn: nvmeTemp > 75 });
  }
  if (pchTemp != null) {
    readings.push({ label: 'Chipsatz (PCH)', value: round(pchTemp, 1), kind: 'board', warn: pchTemp > 95 });
  }
  if (systemTemp != null) {
    readings.push({ label: 'System / Board', value: round(systemTemp, 1), kind: 'board', warn: systemTemp > 80 });
  }
  if (wifiTemp != null) {
    readings.push({ label: 'WLAN', value: round(wifiTemp, 1), kind: 'other', warn: wifiTemp > 90 });
  }

  const cpuTemp = cpuPackage ?? coreMax ?? null;
  return { cpuTemp: round(cpuTemp, 1), sensors: readings };
}

function buildDisks(host, sizeRows, availRows, thresholds) {
  const availMap = new Map();
  for (const r of availRows) {
    if (r.metric?.host !== host) continue;
    const v = numVal(r);
    if (v != null) availMap.set(r.metric.mountpoint || r.metric.volume, v);
  }

  const seen = new Set();
  const disks = [];
  for (const r of sizeRows) {
    if (r.metric?.host !== host) continue;
    const mount = r.metric.mountpoint || r.metric.volume;
    if (!mount || seen.has(mount)) continue;
    seen.add(mount);
    const total = numVal(r);
    const avail = availMap.get(mount);
    if (total == null || total <= 0 || avail == null) continue;
    const used = Math.max(0, total - avail);
    const usedPct = (used / total) * 100;
    disks.push({
      mount,
      fstype: r.metric.fstype || null,
      totalBytes: total,
      usedBytes: used,
      availBytes: avail,
      usedPct: round(usedPct, 1),
      warn: usedPct > thresholds.diskPctWarn,
    });
  }

  disks.sort((a, b) => {
    if (a.mount === '/') return -1;
    if (b.mount === '/') return 1;
    return a.mount.localeCompare(b.mount);
  });
  return disks;
}

function buildGpus(gpuInfoRows, utilRows, memUsedRows, memTotalRows, tempRows, powerRows, powerLimitRows, fanRows, thresholds) {
  const mapByUuid = (rows) => {
    const m = new Map();
    for (const r of rows) {
      const u = r.metric?.uuid;
      const v = numVal(r);
      if (u && v != null) m.set(u, v);
    }
    return m;
  };

  const utilM = mapByUuid(utilRows);
  const usedM = mapByUuid(memUsedRows);
  const totalM = mapByUuid(memTotalRows);
  const tempM = mapByUuid(tempRows);
  const powerM = mapByUuid(powerRows);
  const limitM = mapByUuid(powerLimitRows);
  const fanM = mapByUuid(fanRows);

  const gpus = [];
  for (const r of gpuInfoRows) {
    const m = r.metric || {};
    const uuid = m.uuid;
    if (!uuid) continue;
    const index = Number(m.index ?? gpus.length);
    const vramUsed = usedM.get(uuid) ?? null;
    const vramTotal = totalM.get(uuid) ?? null;
    const vramPct = vramUsed != null && vramTotal ? (vramUsed / vramTotal) * 100 : null;
    const utilRatio = utilM.get(uuid);
    const fanRatio = fanM.get(uuid);
    const tempC = tempM.get(uuid) ?? null;

    gpus.push({
      index,
      uuid,
      name: shortenGpuName(m.name),
      fullName: m.name || `GPU ${index}`,
      driver: m.driver_version || null,
      cuda: m.cuda_version || null,
      utilPct: utilRatio != null ? round(utilRatio * 100, 0) : null,
      vramUsedBytes: vramUsed,
      vramTotalBytes: vramTotal,
      vramPct: round(vramPct, 1),
      tempC: round(tempC, 0),
      tempWarn: tempC != null && tempC > thresholds.gpuTempWarn,
      powerW: round(powerM.get(uuid) ?? null, 1),
      powerLimitW: round(limitM.get(uuid) ?? null, 0),
      fanPct: fanRatio != null ? round(fanRatio * 100, 0) : null,
    });
  }

  gpus.sort((a, b) => a.index - b.index);
  return gpus;
}

function buildSparkline(rows, predicate) {
  const row = predicate ? rows.find(predicate) : rows[0];
  if (!row || !Array.isArray(row.values)) return [];
  return row.values
    .map(([ts, val]) => {
      const n = Number(val);
      return Number.isFinite(n) ? { ts: Number(ts), v: round(n, 2) } : null;
    })
    .filter(Boolean);
}

function parseDnsMetrics(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const byName = new Map();
  for (const r of rows) {
    const name = r.metric?.__name__;
    const v = numVal(r);
    if (!name || v == null) continue;
    byName.set(name, (byName.get(name) || 0) + v);
  }

  const pick = (...candidates) => {
    for (const c of candidates) {
      if (byName.has(c)) return byName.get(c);
    }
    return null;
  };

  const queriesTotal = pick('dnsmasq_queries', 'dnsmasq_queries_total', 'unbound_queries_total');
  const blockedTotal = pick('adblock_queries_blocked_total', 'dnsmasq_blocked', 'dnsmasq_blocked_total');
  const blockedDomains = pick('adblock_blocked_domains', 'adblock_domains_total', 'dnsmasq_adblock_domains');
  const cacheHits = pick('dnsmasq_cache_hits', 'dnsmasq_cache_hits_total', 'unbound_cache_hits_total');
  const cacheMisses = pick('dnsmasq_cache_misses', 'dnsmasq_cache_misses_total', 'unbound_cache_misses_total');

  const cacheHitPct =
    cacheHits != null && cacheMisses != null && cacheHits + cacheMisses > 0
      ? round((cacheHits / (cacheHits + cacheMisses)) * 100, 1)
      : null;
  const blockedPct =
    blockedTotal != null && queriesTotal != null && queriesTotal > 0
      ? round((blockedTotal / queriesTotal) * 100, 1)
      : null;

  return {
    queriesTotal,
    blockedTotal,
    blockedDomains,
    blockedPct,
    cacheHits,
    cacheMisses,
    cacheHitPct,
    rawCount: byName.size,
  };
}

export async function getLabSnapshot({ bypassCache = false } = {}) {
  const url = getPrometheusUrl();
  const { thresholds, hosts, router, knownIpNames } = getLabConfig();
  const cacheKey = `${url}|${hosts.map((h) => h.id).join(',')}`;
  const now = Date.now();
  if (!bypassCache && labCache.data && labCache.key === cacheKey && now - labCache.fetchedAt < LAB_CACHE_TTL_MS) {
    return { ...labCache.data, cached: true };
  }

  const endSec = Math.floor(now / 1000);
  const startSparkSec = endSec - 3600;
  const sparkStep = 180;

  const fsExclude = 'tmpfs|ramfs|devtmpfs|squashfs|overlay|nsfs|autofs|tracefs|proc|sysfs|cgroup.*|debugfs|mqueue|hugetlbfs|pstore|efivarfs|rpc_pipefs|nfs.*|vfat';

  const safeQ = (q) => (q ? promQuery(q).catch(() => []) : Promise.resolve([]));
  const safeR = (q) => (q ? promQueryRange(q, startSparkSec, endSec, sparkStep).catch(() => []) : Promise.resolve([]));

  const linuxNetHosts = hosts
    .filter((h) => h.type === 'linux' || h.type === 'gpu_server')
    .map((h) => escPromRegex(h.promHost || h.id))
    .join('|');
  const gpuHost = hosts.find((h) => h.type === 'gpu_server');
  const gpuPromHost = gpuHost ? escPromLabel(gpuHost.promHost || gpuHost.id) : null;
  const routerHost = hosts.find((h) => h.type === 'router');
  const routerPromHost = routerHost ? escPromLabel(routerHost.promHost || routerHost.id) : null;
  const winHost = hosts.find((h) => h.type === 'windows');
  const winPromHost = winHost ? escPromLabel(winHost.promHost || winHost.id) : null;

  const allRouterDevs = [...router.wanIfaces, ...router.subnetIfaces]
    .map((i) => i.device)
    .filter(Boolean)
    .map(escPromRegex)
    .join('|');
  const wanDevRegex = router.wanIfaces
    .map((i) => i.device)
    .filter(Boolean)
    .map(escPromRegex)
    .join('|');

  const [
    targets,
    upRows,
    uptimeRows,
    cpuPctRows,
    cpuCoresRows,
    load1Rows,
    load5Rows,
    load15Rows,
    memTotalRows,
    memAvailRows,
    memFreeRows,
    memBufRows,
    memCacheRows,
    fsSizeRows,
    fsAvailRows,
    hwmonTempRows,
    hwmonLabelRows,
    thermalTempRows,
    hostNetRxRows,
    hostNetTxRows,
    gpuInfoRows,
    gpuUtilRows,
    gpuMemUsedRows,
    gpuMemTotalRows,
    gpuTempRows,
    gpuPowerRows,
    gpuPowerLimitRows,
    gpuFanRows,
    routerRxRateRows,
    routerTxRateRows,
    routerRx24hRows,
    routerTx24hRows,
    routerMwanUpRows,
    routerMwanUptimeRows,
    routerOpenwrtRows,
    routerNatTopRows,
    routerDnsRows,
    winUptimeRows,
    winCpuRows,
    winMemTotalRows,
    winMemAvailRows,
    winDiskSizeRows,
    winDiskFreeRows,
    winNetRxRows,
    winNetTxRows,
    winOhmCpuTempRows,
    winOhmCpuPowerRows,
    winOhmCpuLoadRows,
    winOhmGpuTempRows,
    winOhmGpuLoadRows,
    winOhmGpuPowerRows,
    winOhmGpuBytesRows,
    sparkCpuRows,
    sparkGpuTempRows,
    sparkGpuUtilRows,
    sparkRouterWanRows,
    sparkWinCpuRows,
  ] = await Promise.all([
    promTargets(),
    safeQ('up'),
    safeQ('time() - node_boot_time_seconds'),
    safeQ('100 - (avg by (host) (rate(node_cpu_seconds_total{mode="idle"}[2m])) * 100)'),
    safeQ('count by (host) (node_cpu_seconds_total{mode="idle"})'),
    safeQ('node_load1'),
    safeQ('node_load5'),
    safeQ('node_load15'),
    safeQ('node_memory_MemTotal_bytes'),
    safeQ('node_memory_MemAvailable_bytes'),
    safeQ('node_memory_MemFree_bytes'),
    safeQ('node_memory_Buffers_bytes'),
    safeQ('node_memory_Cached_bytes'),
    safeQ(`node_filesystem_size_bytes{fstype!~"${fsExclude}",mountpoint!~"/boot.*|/snap.*"}`),
    safeQ(`node_filesystem_avail_bytes{fstype!~"${fsExclude}",mountpoint!~"/boot.*|/snap.*"}`),
    safeQ('node_hwmon_temp_celsius'),
    safeQ('node_hwmon_sensor_label'),
    safeQ('node_thermal_zone_temp'),
    safeQ(linuxNetHosts ? `sum by (host) (rate(node_network_receive_bytes_total{host=~"${linuxNetHosts}",device!~"lo|docker.*|br-.*|veth.*|virbr.*|lxdbr.*|nordlynx|tun.*|wg.*|enp.*"}[2m])) * 8` : null),
    safeQ(linuxNetHosts ? `sum by (host) (rate(node_network_transmit_bytes_total{host=~"${linuxNetHosts}",device!~"lo|docker.*|br-.*|veth.*|virbr.*|lxdbr.*|nordlynx|tun.*|wg.*|enp.*"}[2m])) * 8` : null),
    safeQ(gpuPromHost ? `nvidia_smi_gpu_info{host="${gpuPromHost}"}` : null),
    safeQ(gpuPromHost ? `nvidia_smi_utilization_gpu_ratio{host="${gpuPromHost}"}` : null),
    safeQ(gpuPromHost ? `nvidia_smi_memory_used_bytes{host="${gpuPromHost}"}` : null),
    safeQ(gpuPromHost ? `nvidia_smi_memory_total_bytes{host="${gpuPromHost}"}` : null),
    safeQ(gpuPromHost ? `nvidia_smi_temperature_gpu{host="${gpuPromHost}"}` : null),
    safeQ(gpuPromHost ? `nvidia_smi_power_draw_watts{host="${gpuPromHost}"}` : null),
    safeQ(gpuPromHost ? `nvidia_smi_power_limit_watts{host="${gpuPromHost}"}` : null),
    safeQ(gpuPromHost ? `nvidia_smi_fan_speed_ratio{host="${gpuPromHost}"}` : null),
    safeQ(routerPromHost && allRouterDevs ? `rate(node_network_receive_bytes_total{host="${routerPromHost}",device=~"${allRouterDevs}"}[2m]) * 8` : null),
    safeQ(routerPromHost && allRouterDevs ? `rate(node_network_transmit_bytes_total{host="${routerPromHost}",device=~"${allRouterDevs}"}[2m]) * 8` : null),
    safeQ(routerPromHost && allRouterDevs ? `increase(node_network_receive_bytes_total{host="${routerPromHost}",device=~"${allRouterDevs}"}[24h])` : null),
    safeQ(routerPromHost && allRouterDevs ? `increase(node_network_transmit_bytes_total{host="${routerPromHost}",device=~"${allRouterDevs}"}[24h])` : null),
    safeQ(routerPromHost ? `mwan3_interface_up{host="${routerPromHost}"}` : null),
    safeQ(routerPromHost ? `mwan3_interface_uptime{host="${routerPromHost}"}` : null),
    safeQ(routerPromHost ? `node_openwrt_info{host="${routerPromHost}"}` : null),
    safeQ(routerPromHost ? `topk(8, sum by (src) (node_nat_traffic{host="${routerPromHost}",src=~"${escPromLabel(router.natSrcRegex)}"}))` : null),
    safeQ(routerPromHost ? `{__name__=~"(dnsmasq|adblock|unbound)_.*",host="${routerPromHost}"}` : null),
    safeQ(winPromHost ? `time() - (windows_system_boot_time_timestamp{host="${winPromHost}"} or windows_system_system_up_time{host="${winPromHost}"})` : null),
    safeQ(winPromHost ? `100 - (avg by (host) (rate(windows_cpu_time_seconds_total{mode="idle",host="${winPromHost}"}[2m])) * 100) or 100 - (avg by (host) (rate(windows_cpu_time_total{mode="idle",host="${winPromHost}"}[2m])) * 100)` : null),
    safeQ(winPromHost ? `windows_memory_physical_total_bytes{host="${winPromHost}"} or windows_cs_physical_memory_bytes{host="${winPromHost}"}` : null),
    safeQ(winPromHost ? `windows_memory_available_bytes{host="${winPromHost}"} or windows_os_physical_memory_free_bytes{host="${winPromHost}"}` : null),
    safeQ(winPromHost ? `windows_logical_disk_size_bytes{host="${winPromHost}",volume!~"HarddiskVolume.*"}` : null),
    safeQ(winPromHost ? `windows_logical_disk_free_bytes{host="${winPromHost}",volume!~"HarddiskVolume.*"}` : null),
    safeQ(winPromHost ? `sum by (host) (rate(windows_net_bytes_received_total{host="${winPromHost}"}[2m])) * 8` : null),
    safeQ(winPromHost ? `sum by (host) (rate(windows_net_bytes_sent_total{host="${winPromHost}"}[2m])) * 8` : null),
    safeQ(winPromHost ? `ohm_cpu_celsius{host="${winPromHost}"}` : null),
    safeQ(winPromHost ? `ohm_cpu_watts{host="${winPromHost}",sensor=~"Package|CPU Package"}` : null),
    safeQ(winPromHost ? `ohm_cpu_load_percent{host="${winPromHost}",sensor="CPU Total"}` : null),
    safeQ(winPromHost ? `{__name__=~"ohm_gpu(nvidia|amd|intel)_celsius",host="${winPromHost}"}` : null),
    safeQ(winPromHost ? `{__name__=~"ohm_gpu(nvidia|amd|intel)_load_percent",host="${winPromHost}",sensor=~"GPU Core|D3D 3D"}` : null),
    safeQ(winPromHost ? `{__name__=~"ohm_gpu(nvidia|amd|intel)_watts",host="${winPromHost}",sensor=~"GPU Package|GPU Total|.*Package.*"}` : null),
    safeQ(winPromHost ? `{__name__=~"ohm_gpu(nvidia|amd|intel)_bytes",host="${winPromHost}",sensor=~"GPU Memory Used|GPU Memory Total"}` : null),
    safeR('100 - (avg by (host) (rate(node_cpu_seconds_total{mode="idle"}[2m])) * 100)'),
    safeR(gpuPromHost ? `max(nvidia_smi_temperature_gpu{host="${gpuPromHost}"})` : null),
    safeR(gpuPromHost ? `avg(nvidia_smi_utilization_gpu_ratio{host="${gpuPromHost}"}) * 100` : null),
    safeR(routerPromHost && wanDevRegex ? `sum(rate(node_network_receive_bytes_total{host="${routerPromHost}",device=~"${wanDevRegex}"}[2m]) + rate(node_network_transmit_bytes_total{host="${routerPromHost}",device=~"${wanDevRegex}"}[2m])) * 8 / 1e6` : null),
    safeR(winPromHost ? `max(ohm_cpu_load_percent{host="${winPromHost}",sensor="CPU Total"}) or (100 - (avg(rate(windows_cpu_time_seconds_total{mode="idle",host="${winPromHost}"}[2m])) * 100)) or (100 - (avg(rate(windows_cpu_time_total{mode="idle",host="${winPromHost}"}[2m])) * 100))` : null),
  ]);

  const upByJob = new Map();
  for (const r of upRows) {
    if (r.metric?.job) upByJob.set(r.metric.job, numVal(r) === 1);
  }

  const targetSummary = targets.map((t) => ({
    job: t.labels?.job || '',
    host: t.labels?.host || '',
    url: t.scrapeUrl || '',
    health: t.health || 'unknown',
    lastError: t.lastError || '',
    lastScrape: t.lastScrape || null,
  }));

  const uptimeM = byHostMap(uptimeRows);
  const cpuPctM = byHostMap(cpuPctRows);
  const cpuCoresM = byHostMap(cpuCoresRows);
  const load1M = byHostMap(load1Rows);
  const load5M = byHostMap(load5Rows);
  const load15M = byHostMap(load15Rows);
  const memTotalM = byHostMap(memTotalRows);
  const memAvailM = byHostMap(memAvailRows);
  const memFreeM = byHostMap(memFreeRows);
  const memBufM = byHostMap(memBufRows);
  const memCacheM = byHostMap(memCacheRows);
  const hostRxM = byHostMap(hostNetRxRows);
  const hostTxM = byHostMap(hostNetTxRows);

  const buildLinuxRam = (host) => {
    const total = memTotalM.get(host);
    if (!total) return null;
    let avail = memAvailM.get(host);
    if (avail == null) {
      const free = memFreeM.get(host);
      if (free != null) {
        avail = free + (memBufM.get(host) || 0) + (memCacheM.get(host) || 0);
      }
    }
    if (avail == null) return null;
    const used = Math.max(0, total - avail);
    return {
      totalBytes: total,
      usedBytes: used,
      availBytes: avail,
      usedPct: round((used / total) * 100, 1),
    };
  };

  let allGpus = [];
  let allWan = [];
  let anyRouterUp = false;

  const devices = hosts.map((h) => {
    const pHost = h.promHost || h.id;
    const pJob = h.promJob || h.id;
    const metrics = metricsForHostType(h.type);

    if (h.type === 'router') {
      const routerUp = upByJob.get(pJob) === true;
      anyRouterUp = anyRouterUp || routerUp;
      const routerTemps = buildTemperatures(pHost, hwmonTempRows, hwmonLabelRows, thermalTempRows, thresholds);
      const routerDisks = buildDisks(pHost, fsSizeRows, fsAvailRows, thresholds);
      const byDev = (rows) => {
        const m = new Map();
        for (const r of rows) {
          const d = r.metric?.device;
          const v = numVal(r);
          if (d && v != null) m.set(d, v);
        }
        return m;
      };
      const rRxRate = byDev(routerRxRateRows);
      const rTxRate = byDev(routerTxRateRows);
      const rRx24h = byDev(routerRx24hRows);
      const rTx24h = byDev(routerTx24hRows);
      const mwanUp = new Map();
      for (const r of routerMwanUpRows) {
        if (r.metric?.interface) mwanUp.set(r.metric.interface, numVal(r) === 1);
      }
      const mwanUptime = new Map();
      for (const r of routerMwanUptimeRows) {
        if (r.metric?.interface) mwanUptime.set(r.metric.interface, numVal(r));
      }
      const openwrtInfo = routerOpenwrtRows[0]?.metric || null;

      const mapIface = (spec, isWan) => {
        const rxBps = rRxRate.get(spec.device) ?? null;
        const txBps = rTxRate.get(spec.device) ?? null;
        const rx24hBytes = rRx24h.get(spec.device) ?? null;
        const tx24hBytes = rTx24h.get(spec.device) ?? null;
        return {
          ...spec,
          rxBps: round(rxBps, 0),
          txBps: round(txBps, 0),
          totalMbps: rxBps != null && txBps != null ? round((rxBps + txBps) / 1e6, 2) : null,
          rx24hBytes: rx24hBytes != null ? Math.round(rx24hBytes) : null,
          tx24hBytes: tx24hBytes != null ? Math.round(tx24hBytes) : null,
          total24hBytes: rx24hBytes != null && tx24hBytes != null ? Math.round(rx24hBytes + tx24hBytes) : null,
          online: isWan && mwanUp.has(spec.id) ? mwanUp.get(spec.id) : null,
          uptimeSec: isWan && mwanUptime.has(spec.id) ? round(mwanUptime.get(spec.id), 0) : null,
        };
      };

      const wan = routerUp ? router.wanIfaces.map((s) => mapIface(s, true)) : [];
      const subnets = routerUp ? router.subnetIfaces.map((s) => mapIface(s, false)) : [];
      allWan = wan;
      const topTalkers = routerUp
        ? routerNatTopRows
            .map((r) => {
              const ip = r.metric?.src || '';
              const bytes = numVal(r);
              return ip && bytes != null && bytes > 0
                ? { ip, label: knownIpNames[ip] || null, bytes: Math.round(bytes) }
                : null;
            })
            .filter(Boolean)
            .sort((a, b) => b.bytes - a.bytes)
        : [];
      const dns = routerUp ? parseDnsMetrics(routerDnsRows) : null;

      return {
        ...h,
        metrics,
        subtitle: openwrtInfo?.release
          ? `OpenWrt ${openwrtInfo.release} · ${openwrtInfo.system ? openwrtInfo.system.replace(/\(R\)/g, '').replace(/\s+@.*/, '') : 'Gateway'}`
          : h.subtitle,
        status: routerUp ? 'up' : 'no_data',
        uptimeSec: routerUp ? round(uptimeM.get(pHost), 0) : null,
        cpuPct: routerUp ? round(cpuPctM.get(pHost), 1) : null,
        cpuCores: cpuCoresM.get(pHost) ?? null,
        load: routerUp
          ? { l1: round(load1M.get(pHost), 2), l5: round(load5M.get(pHost), 2), l15: round(load15M.get(pHost), 2) }
          : null,
        ram: routerUp ? buildLinuxRam(pHost) : null,
        disks: routerUp ? routerDisks : [],
        cpuTempC: routerUp ? routerTemps.cpuTemp : null,
        temperatures: routerUp ? routerTemps.sensors : [],
        wan,
        subnets,
        topTalkers,
        dns,
        sparklines: {
          cpu: buildSparkline(sparkCpuRows, (r) => r.metric?.host === pHost),
          wan: buildSparkline(sparkRouterWanRows),
        },
      };
    }

    if (h.type === 'windows') {
      const hwJob = h.hwJob || `${pHost}_hw`;
      const pcUp = upByJob.get(pJob) === true || upByJob.get(hwJob) === true;
      const winTotal = winMemTotalRows[0] ? numVal(winMemTotalRows[0]) : null;
      const winAvail = winMemAvailRows[0] ? numVal(winMemAvailRows[0]) : null;
      const pcRam =
        pcUp && winTotal && winAvail != null
          ? {
              totalBytes: winTotal,
              usedBytes: Math.max(0, winTotal - winAvail),
              availBytes: winAvail,
              usedPct: round(((winTotal - winAvail) / winTotal) * 100, 1),
            }
          : null;

      const pickBySensor = (rows, matchers) => {
        for (const m of matchers) {
          const hit = rows.find((r) => {
            const s = r.metric?.sensor || '';
            return typeof m === 'string' ? s === m : m.test(s);
          });
          if (hit) {
            const v = numVal(hit);
            if (v != null) return { value: v, row: hit };
          }
        }
        return null;
      };

      const pcCpuTempRow = pickBySensor(winOhmCpuTempRows, ['Core (Tctl/Tdie)', 'CPU Package', 'Package', /tctl|tdie/i]);
      const pcCpuTempC = pcUp
        ? pcCpuTempRow
          ? round(pcCpuTempRow.value, 1)
          : winOhmCpuTempRows.length
            ? round(Math.max(...winOhmCpuTempRows.map(numVal).filter((v) => v != null)), 1)
            : null
        : null;
      const pcCpuPowerW = pcUp && winOhmCpuPowerRows[0] ? round(numVal(winOhmCpuPowerRows[0]), 1) : null;
      const pcCpuLoadOhm = winOhmCpuLoadRows[0] ? numVal(winOhmCpuLoadRows[0]) : null;
      const pcCpuLoadWin = winCpuRows[0] ? numVal(winCpuRows[0]) : null;
      const pcCpuPct = pcUp ? round(pcCpuLoadOhm ?? pcCpuLoadWin, 1) : null;

      const pcGpuName =
        winOhmGpuTempRows[0]?.metric?.hardware ||
        winOhmGpuLoadRows[0]?.metric?.hardware ||
        winOhmGpuPowerRows[0]?.metric?.hardware ||
        null;
      const pcGpuTempRow = pickBySensor(winOhmGpuTempRows, ['GPU Core', 'GPU Temperature']);
      const pcGpuHotspotRow = pickBySensor(winOhmGpuTempRows, ['GPU Hot Spot', /hot\s*spot/i]);
      const pcGpuLoadRow = pickBySensor(winOhmGpuLoadRows, ['GPU Core', 'D3D 3D']);
      const pcGpuPowerW = pcUp && winOhmGpuPowerRows[0] ? round(numVal(winOhmGpuPowerRows[0]), 1) : null;
      const pcVramUsedRow = pickBySensor(winOhmGpuBytesRows, ['GPU Memory Used']);
      const pcVramTotalRow = pickBySensor(winOhmGpuBytesRows, ['GPU Memory Total']);
      const pcVramPct =
        pcVramUsedRow && pcVramTotalRow && pcVramTotalRow.value > 0
          ? round((pcVramUsedRow.value / pcVramTotalRow.value) * 100, 1)
          : null;
      const pcGpuTempC = pcUp && pcGpuTempRow ? round(pcGpuTempRow.value, 1) : null;
      const pcGpuHotspotC = pcUp && pcGpuHotspotRow ? round(pcGpuHotspotRow.value, 1) : null;
      const pcGpu =
        pcUp && (pcGpuName || pcGpuTempC != null || pcGpuLoadRow || pcGpuPowerW != null)
          ? {
              name: shortenGpuName(pcGpuName || 'GPU'),
              fullName: pcGpuName || 'GPU',
              loadPct: pcGpuLoadRow ? round(pcGpuLoadRow.value, 0) : null,
              tempC: pcGpuTempC,
              hotspotC: pcGpuHotspotC,
              tempWarn: (pcGpuHotspotC ?? pcGpuTempC) != null && (pcGpuHotspotC != null ? pcGpuHotspotC >= 90 : pcGpuTempC > thresholds.gpuTempWarn),
              powerW: pcGpuPowerW,
              vramUsedBytes: pcVramUsedRow ? Math.round(pcVramUsedRow.value) : null,
              vramTotalBytes: pcVramTotalRow ? Math.round(pcVramTotalRow.value) : null,
              vramPct: pcVramPct,
            }
          : null;

      const pcTotalPowerW =
        pcUp && (pcCpuPowerW != null || pcGpuPowerW != null)
          ? round((pcCpuPowerW || 0) + (pcGpuPowerW || 0), 0)
          : null;

      const pcTemps = [];
      if (pcCpuTempC != null) {
        pcTemps.push({ label: 'CPU', value: pcCpuTempC, kind: 'cpu', warn: pcCpuTempC >= thresholds.cpuTempWarn });
      }
      if (pcGpuTempC != null) {
        pcTemps.push({ label: 'GPU Core', value: pcGpuTempC, kind: 'gpu', warn: pcGpuTempC > thresholds.gpuTempWarn });
      }
      if (pcGpuHotspotC != null) {
        pcTemps.push({ label: 'GPU Hotspot', value: pcGpuHotspotC, kind: 'gpu', warn: pcGpuHotspotC >= 90 });
      }

      return {
        ...h,
        metrics,
        status: pcUp ? 'up' : 'off',
        uptimeSec: pcUp && winUptimeRows[0] ? round(numVal(winUptimeRows[0]), 0) : null,
        cpuPct: pcCpuPct,
        cpuCores: null,
        load: null,
        ram: pcRam,
        disks: pcUp ? buildDisks(pHost, winDiskSizeRows, winDiskFreeRows, thresholds) : [],
        cpuTempC: pcCpuTempC,
        cpuPowerW: pcCpuPowerW,
        totalPowerW: pcTotalPowerW,
        pcGpu,
        temperatures: pcTemps,
        net: pcUp
          ? {
              rxBps: winNetRxRows[0] ? round(numVal(winNetRxRows[0]), 0) : null,
              txBps: winNetTxRows[0] ? round(numVal(winNetTxRows[0]), 0) : null,
            }
          : null,
        sparklines: {
          cpu: buildSparkline(sparkWinCpuRows),
        },
      };
    }

    if (h.type === 'gpu_server') {
      const hostUp = upByJob.get(pJob) === true;
      const gpuUp = upByJob.get(h.gpuJob || `gpu_${pHost}`) === true;
      const temps = buildTemperatures(pHost, hwmonTempRows, hwmonLabelRows, thermalTempRows, thresholds);
      const disks = buildDisks(pHost, fsSizeRows, fsAvailRows, thresholds);
      const gpus = gpuUp
        ? buildGpus(gpuInfoRows, gpuUtilRows, gpuMemUsedRows, gpuMemTotalRows, gpuTempRows, gpuPowerRows, gpuPowerLimitRows, gpuFanRows, thresholds)
        : [];
      allGpus = gpus;

      return {
        ...h,
        metrics,
        status: hostUp ? 'up' : 'down',
        gpuExporterUp: gpuUp,
        uptimeSec: hostUp ? round(uptimeM.get(pHost), 0) : null,
        cpuPct: hostUp ? round(cpuPctM.get(pHost), 1) : null,
        cpuCores: cpuCoresM.get(pHost) ?? null,
        load: hostUp
          ? { l1: round(load1M.get(pHost), 2), l5: round(load5M.get(pHost), 2), l15: round(load15M.get(pHost), 2) }
          : null,
        ram: hostUp ? buildLinuxRam(pHost) : null,
        disks: hostUp ? disks : [],
        cpuTempC: hostUp ? temps.cpuTemp : null,
        temperatures: hostUp ? temps.sensors : [],
        net: hostUp ? { rxBps: round(hostRxM.get(pHost), 0), txBps: round(hostTxM.get(pHost), 0) } : null,
        gpus,
        sparklines: {
          cpu: buildSparkline(sparkCpuRows, (r) => r.metric?.host === pHost),
          gpuTemp: buildSparkline(sparkGpuTempRows),
          gpuUtil: buildSparkline(sparkGpuUtilRows),
        },
      };
    }

    // Default: standard linux node
    const hostUp = upByJob.get(pJob) === true;
    const temps = buildTemperatures(pHost, hwmonTempRows, hwmonLabelRows, thermalTempRows, thresholds);
    const disks = buildDisks(pHost, fsSizeRows, fsAvailRows, thresholds);
    return {
      ...h,
      metrics,
      status: hostUp ? 'up' : 'down',
      uptimeSec: hostUp ? round(uptimeM.get(pHost), 0) : null,
      cpuPct: hostUp ? round(cpuPctM.get(pHost), 1) : null,
      cpuCores: cpuCoresM.get(pHost) ?? null,
      load: hostUp
        ? { l1: round(load1M.get(pHost), 2), l5: round(load5M.get(pHost), 2), l15: round(load15M.get(pHost), 2) }
        : null,
      ram: hostUp ? buildLinuxRam(pHost) : null,
      disks: hostUp ? disks : [],
      cpuTempC: hostUp ? temps.cpuTemp : null,
      temperatures: hostUp ? temps.sensors : [],
      net: hostUp ? { rxBps: round(hostRxM.get(pHost), 0), txBps: round(hostTxM.get(pHost), 0) } : null,
      sparklines: {
        cpu: buildSparkline(sparkCpuRows, (r) => r.metric?.host === pHost),
      },
    };
  });

  // Summary + warnings
  const devicesUp = devices.filter((d) => d.status === 'up').length;
  const gpuMaxTemp = allGpus.length ? Math.max(...allGpus.map((g) => g.tempC ?? 0)) : null;
  const gpuMaxUtil = allGpus.length ? Math.max(...allGpus.map((g) => g.utilPct ?? 0)) : null;
  const gpuTotalPowerW = allGpus.length ? round(allGpus.reduce((sum, g) => sum + (g.powerW || 0), 0), 0) : null;
  const wanRxBps = allWan.reduce((s, w) => s + (w.rxBps || 0), 0);
  const wanTxBps = allWan.reduce((s, w) => s + (w.txBps || 0), 0);
  const hasWan = anyRouterUp && allWan.some((w) => w.rxBps != null || w.txBps != null);
  const wanTotalMbps = hasWan ? round((wanRxBps + wanTxBps) / 1e6, 1) : null;

  const warnings = [];
  for (const d of devices) {
    if (d.status === 'down') {
      warnings.push({ host: d.id, kind: 'down', text: `${d.name} nicht erreichbar` });
    }
    if (d.cpuTempC != null && d.cpuTempC > thresholds.cpuTempWarn) {
      warnings.push({ host: d.id, kind: 'temp', text: `${d.name} CPU ${d.cpuTempC} °C` });
    }
    for (const dk of d.disks || []) {
      if (dk.warn) {
        warnings.push({ host: d.id, kind: 'disk', text: `${d.name} ${dk.mount} ${dk.usedPct}% voll` });
      }
    }
  }
  const gpuHostId = gpuHost?.id || 'gpu';
  for (const g of allGpus) {
    if (g.tempWarn) {
      warnings.push({ host: gpuHostId, kind: 'gpu_temp', text: `GPU ${g.index} ${g.tempC} °C` });
    }
  }

  const payload = {
    fetchedAt: new Date(now).toISOString(),
    cached: false,
    prometheusUrl: url,
    thresholds,
    summary: {
      devicesUp,
      devicesTotal: devices.length,
      gpuMaxTemp,
      gpuMaxUtil,
      gpuTotalPowerW,
      hasWan,
      wanTotalMbps,
      wanRxMbps: hasWan ? round(wanRxBps / 1e6, 1) : null,
      wanTxMbps: hasWan ? round(wanTxBps / 1e6, 1) : null,
      warningCount: warnings.length,
      warnings,
    },
    devices,
    targets: targetSummary,
  };

  labCache = { key: cacheKey, fetchedAt: now, data: payload };
  return payload;
}

// Config-driven whitelist for range queries (prevents PromQL injection from request parameters)
function buildRangeQuerySpecs() {
  const { hosts, router } = getLabConfig();
  const specs = {};

  for (const h of hosts) {
    const pHost = escPromLabel(h.promHost || h.id);
    const labelName = h.name || h.id;

    if (h.type === 'windows') {
      specs[h.id] = {
        cpu: {
          label: `${labelName} · CPU-Auslastung`,
          unit: '%',
          query: `max(ohm_cpu_load_percent{host="${pHost}",sensor="CPU Total"}) or (100 - (avg(rate(windows_cpu_time_seconds_total{mode="idle",host="${pHost}"}[2m])) * 100)) or (100 - (avg(rate(windows_cpu_time_total{mode="idle",host="${pHost}"}[2m])) * 100))`,
          singleSeriesName: 'CPU',
        },
        ram: {
          label: `${labelName} · RAM-Belegung`,
          unit: '%',
          query: `(1 - ((windows_memory_available_bytes{host="${pHost}"} or windows_os_physical_memory_free_bytes{host="${pHost}"}) / (windows_memory_physical_total_bytes{host="${pHost}"} or windows_cs_physical_memory_bytes{host="${pHost}"}))) * 100`,
          singleSeriesName: 'RAM',
        },
        temp: {
          label: `${labelName} · CPU-Temperatur`,
          unit: '°C',
          query: `max(ohm_cpu_celsius{host="${pHost}",sensor=~"Core \\\\(Tctl/Tdie\\\\)|CPU Package|Package"}) or max(ohm_cpu_celsius{host="${pHost}"})`,
          singleSeriesName: 'CPU',
        },
        gpu_temp: {
          label: `${labelName} · GPU-Temperatur`,
          unit: '°C',
          multi: [
            { key: 'core', name: 'GPU Core', color: 'acc2', query: `max({__name__=~"ohm_gpu(nvidia|amd|intel)_celsius",host="${pHost}",sensor=~"GPU Core|GPU Temperature"})` },
            { key: 'hotspot', name: 'GPU Hotspot', color: 'warn', query: `max({__name__=~"ohm_gpu(nvidia|amd|intel)_celsius",host="${pHost}",sensor=~"GPU Hot Spot|.*Hot Spot.*"})` },
          ],
        },
        gpu_util: {
          label: `${labelName} · GPU-Auslastung`,
          unit: '%',
          query: `max({__name__=~"ohm_gpu(nvidia|amd|intel)_load_percent",host="${pHost}",sensor="GPU Core"}) or max({__name__=~"ohm_gpu(nvidia|amd|intel)_load_percent",host="${pHost}",sensor="D3D 3D"})`,
          singleSeriesName: 'GPU',
        },
        power: {
          label: `${labelName} · Leistung`,
          unit: 'W',
          multi: [
            { key: 'gpu', name: 'GPU', color: 'acc2', query: `max({__name__=~"ohm_gpu(nvidia|amd|intel)_watts",host="${pHost}",sensor=~"GPU Package|GPU Total|.*Package.*"})` },
            { key: 'cpu', name: 'CPU', color: 'acc', query: `max(ohm_cpu_watts{host="${pHost}",sensor=~"Package|CPU Package"})` },
          ],
        },
      };
      continue;
    }

    if (h.type === 'router') {
      const wanColors = ['acc2', 'acc', 'warn', 'txt2', 'down'];
      const wanMulti = [];
      router.wanIfaces.forEach((w, idx) => {
        const dev = escPromLabel(w.device);
        const rxColor = wanColors[(idx * 2) % wanColors.length];
        const txColor = wanColors[(idx * 2 + 1) % wanColors.length];
        wanMulti.push({
          key: `${w.id}_rx`,
          name: `${w.name} ↓`,
          color: rxColor,
          query: `rate(node_network_receive_bytes_total{host="${pHost}",device="${dev}"}[2m]) * 8 / 1e6`,
        });
        wanMulti.push({
          key: `${w.id}_tx`,
          name: `${w.name} ↑`,
          color: txColor,
          query: `rate(node_network_transmit_bytes_total{host="${pHost}",device="${dev}"}[2m]) * 8 / 1e6`,
        });
      });

      const subnetMulti = router.subnetIfaces.map((s, idx) => {
        const dev = escPromLabel(s.device);
        return {
          key: s.id,
          name: `${s.name} (${s.device})`,
          color: SERIES_PALETTE[idx % SERIES_PALETTE.length],
          query: `(rate(node_network_receive_bytes_total{host="${pHost}",device="${dev}"}[2m]) + rate(node_network_transmit_bytes_total{host="${pHost}",device="${dev}"}[2m])) * 8 / 1e6`,
        };
      });

      specs[h.id] = {
        wan: {
          label: `${labelName} · WAN-Durchsatz`,
          unit: 'Mbit/s',
          multi: wanMulti,
        },
        subnets: {
          label: `${labelName} · Subnetz-Traffic`,
          unit: 'Mbit/s',
          multi: subnetMulti,
        },
        cpu: {
          label: `${labelName} · CPU-Auslastung`,
          unit: '%',
          query: `100 - (avg(rate(node_cpu_seconds_total{mode="idle",host="${pHost}"}[2m])) * 100)`,
          singleSeriesName: 'CPU',
        },
        ram: {
          label: `${labelName} · RAM-Belegung`,
          unit: '%',
          query: `(1 - (node_memory_MemAvailable_bytes{host="${pHost}"} / node_memory_MemTotal_bytes{host="${pHost}"})) * 100`,
          singleSeriesName: 'RAM',
        },
        temp: {
          label: `${labelName} · Temperatur`,
          unit: '°C',
          query: `max(node_hwmon_temp_celsius{host="${pHost}",chip=~".*coretemp.*"})`,
          singleSeriesName: 'CPU Package',
        },
      };
      continue;
    }

    const netDev = escPromLabel(h.netDeviceRegex || 'eth0|enp.*|eno.*');
    const netMatcher = /[|*+?()[\]]/.test(netDev) ? `device=~"${netDev}"` : `device="${netDev}"`;
    const baseSpec = {
      cpu: {
        label: `${labelName} · CPU-Auslastung`,
        unit: '%',
        query: `100 - (avg(rate(node_cpu_seconds_total{mode="idle",host="${pHost}"}[2m])) * 100)`,
        singleSeriesName: 'CPU',
      },
      ram: {
        label: `${labelName} · RAM-Belegung`,
        unit: '%',
        query: `(1 - (node_memory_MemAvailable_bytes{host="${pHost}"} / node_memory_MemTotal_bytes{host="${pHost}"})) * 100`,
        singleSeriesName: 'RAM',
      },
      load: {
        label: `${labelName} · Systemlast (Load 1m)`,
        unit: '',
        query: `node_load1{host="${pHost}"}`,
        singleSeriesName: 'Load 1m',
      },
      temp: {
        label: `${labelName} · CPU-Temperatur`,
        unit: '°C',
        query: `max(node_hwmon_temp_celsius{host="${pHost}",chip=~".*coretemp.*"})`,
        singleSeriesName: 'CPU Package',
      },
      net: {
        label: `${labelName} · Netzwerk`,
        unit: 'Mbit/s',
        multi: [
          { key: 'rx', name: 'Empfang', color: 'acc2', query: `sum(rate(node_network_receive_bytes_total{host="${pHost}",${netMatcher}}[2m])) * 8 / 1e6` },
          { key: 'tx', name: 'Senden', color: 'acc', query: `sum(rate(node_network_transmit_bytes_total{host="${pHost}",${netMatcher}}[2m])) * 8 / 1e6` },
        ],
      },
    };

    if (h.type === 'gpu_server') {
      baseSpec.gpu_temp = {
        label: `${labelName} · GPU-Temperatur`,
        unit: '°C',
        query: `nvidia_smi_temperature_gpu{host="${pHost}"}`,
        gpuJoin: true,
        gpuHost: pHost,
      };
      baseSpec.gpu_util = {
        label: `${labelName} · GPU-Auslastung`,
        unit: '%',
        query: `nvidia_smi_utilization_gpu_ratio{host="${pHost}"} * 100`,
        gpuJoin: true,
        gpuHost: pHost,
      };
      baseSpec.gpu_vram = {
        label: `${labelName} · GPU-VRAM`,
        unit: '%',
        query: `(nvidia_smi_memory_used_bytes{host="${pHost}"} / nvidia_smi_memory_total_bytes{host="${pHost}"}) * 100`,
        gpuJoin: true,
        gpuHost: pHost,
      };
      baseSpec.gpu_power = {
        label: `${labelName} · GPU-Leistung`,
        unit: 'W',
        query: `nvidia_smi_power_draw_watts{host="${pHost}"}`,
        gpuJoin: true,
        gpuHost: pHost,
      };
    }

    specs[h.id] = baseSpec;
  }

  return specs;
}

export function listAllowedMetrics() {
  const specs = buildRangeQuerySpecs();
  const out = {};
  for (const [host, metrics] of Object.entries(specs)) {
    out[host] = Object.keys(metrics);
  }
  return out;
}

export async function getLabRange({ host, metric, range }) {
  const specs = buildRangeQuerySpecs();
  const hostSpecs = specs[host];
  if (!hostSpecs) {
    const err = new Error(`Unbekannter Host: ${host}`);
    err.status = 400;
    throw err;
  }
  const spec = hostSpecs[metric];
  if (!spec) {
    const err = new Error(`Unbekannte Metrik '${metric}' für Host '${host}'`);
    err.status = 400;
    throw err;
  }
  const rangeSpec = ALLOWED_RANGES[range];
  if (!rangeSpec) {
    const err = new Error(`Ungültiger Zeitraum '${range}' (erlaubt: 1h, 24h, 7d)`);
    err.status = 400;
    throw err;
  }

  const cacheKey = `${getPrometheusUrl()}|${host}|${metric}|${range}`;
  const now = Date.now();
  const hit = rangeCache.get(cacheKey);
  if (hit && now - hit.fetchedAt < RANGE_CACHE_TTL_MS) {
    return { ...hit.data, cached: true };
  }

  const endSec = Math.floor(now / 1000);
  const startSec = endSec - rangeSpec.seconds;
  const tsMap = new Map();
  const series = [];

  const mergeValues = (key, values) => {
    for (const [tsRaw, valRaw] of values || []) {
      const ts = Number(tsRaw);
      const val = Number(valRaw);
      if (!Number.isFinite(ts) || !Number.isFinite(val)) continue;
      let point = tsMap.get(ts);
      if (!point) {
        point = { ts };
        tsMap.set(ts, point);
      }
      point[key] = round(val, 2);
    }
  };

  if (spec.multi) {
    const results = await Promise.all(
      spec.multi.map((m) => promQueryRange(m.query, startSec, endSec, rangeSpec.step).catch(() => []))
    );
    spec.multi.forEach((m, idx) => {
      series.push({ key: m.key, name: m.name, color: m.color });
      const row = results[idx]?.[0];
      if (row) mergeValues(m.key, row.values);
    });
  } else {
    const [rows, gpuInfoRows] = await Promise.all([
      promQueryRange(spec.query, startSec, endSec, rangeSpec.step),
      spec.gpuJoin ? promQuery(`nvidia_smi_gpu_info{host="${spec.gpuHost}"}`).catch(() => []) : Promise.resolve([]),
    ]);

    if (spec.gpuJoin) {
      const uuidToMeta = new Map();
      for (const info of gpuInfoRows) {
        const m = info.metric || {};
        if (m.uuid) {
          uuidToMeta.set(m.uuid, {
            index: Number(m.index ?? 0),
            name: shortenGpuName(m.name),
          });
        }
      }
      const sorted = [...rows].sort((a, b) => {
        const ia = uuidToMeta.get(a.metric?.uuid)?.index ?? 99;
        const ib = uuidToMeta.get(b.metric?.uuid)?.index ?? 99;
        return ia - ib;
      });
      sorted.forEach((row, idx) => {
        const meta = uuidToMeta.get(row.metric?.uuid);
        const gpuIdx = meta ? meta.index : idx;
        const key = `gpu${gpuIdx}`;
        const label = meta ? `GPU ${gpuIdx} (${meta.name})` : `GPU ${gpuIdx}`;
        series.push({ key, name: label, color: SERIES_PALETTE[idx % SERIES_PALETTE.length] });
        mergeValues(key, row.values);
      });
    } else {
      const key = 'v';
      series.push({ key, name: spec.singleSeriesName || metric, color: 'acc2' });
      if (rows[0]) mergeValues(key, rows[0].values);
    }
  }

  const points = Array.from(tsMap.values()).sort((a, b) => a.ts - b.ts);
  const payload = {
    host,
    metric,
    label: spec.label,
    unit: spec.unit,
    range,
    step: rangeSpec.step,
    series,
    points,
    cached: false,
    fetchedAt: new Date(now).toISOString(),
  };

  rangeCache.set(cacheKey, { fetchedAt: now, data: payload });
  if (rangeCache.size > 80) {
    const oldest = rangeCache.keys().next().value;
    if (oldest) rangeCache.delete(oldest);
  }
  return payload;
}
