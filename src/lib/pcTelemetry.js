// Prometheus client & hardware telemetry aggregation for /api/pc and /api/pc/history.
// Combines windows_exporter (OS metrics) and OhmGraphite / LibreHardwareMonitor (hardware sensors).
// Hardware names are always read dynamically from Prometheus labels (never hardcoded).
import { getSiteConfig } from '@/lib/siteConfig';
import { getPrometheusUrl, promQuery, promQueryRange } from '@/lib/prometheus';

const PC_CACHE_TTL_MS = 10 * 1000;
const HISTORY_CACHE_TTL_MS = 15 * 1000;

let pcCache = { key: null, fetchedAt: 0, data: null };
const historyCache = new Map();

export const PC_HISTORY_RANGES = {
  '1h': { label: '1h', seconds: 3600, step: 30 },
  '6h': { label: '6h', seconds: 21600, step: 120 },
  '24h': { label: '24h', seconds: 86400, step: 300 },
  '7d': { label: '7d', seconds: 604800, step: 1800 },
};

export function clearPcCache() {
  pcCache = { key: null, fetchedAt: 0, data: null };
  historyCache.clear();
}

function escPromLabel(val) {
  return String(val ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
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

function shortenGpuName(name) {
  if (!name) return 'GPU';
  return String(name)
    .replace(/^NVIDIA\s+GeForce\s+/i, '')
    .replace(/^NVIDIA\s+/i, '')
    .replace(/^AMD\s+Radeon\s+/i, 'Radeon ')
    .trim();
}

function sensorLevel(val, warn, crit) {
  if (val == null || !Number.isFinite(val)) return 'ok';
  if (crit != null && val >= crit) return 'crit';
  if (warn != null && val >= warn) return 'warn';
  return 'ok';
}

export function getPcConfig() {
  const cfg = getSiteConfig();
  const pc = cfg.pc || {};
  const thresholds = {
    cpuTempWarn: 85,
    cpuTempCrit: 92,
    gpuHotspotWarn: 90,
    gpuHotspotCrit: 100,
    ssdTempWarn: 65,
    diskFreePctWarn: 10,
    ...(pc.thresholds || {}),
  };
  return {
    name: pc.name || 'Desktop-PC',
    promHost: pc.promHost || 'desktop-pc',
    promJob: pc.promJob || pc.promHost || 'desktop-pc',
    hwJob: pc.hwJob || `${pc.promHost || 'desktop-pc'}_hw`,
    thresholds,
  };
}

function pickSensor(rows, matchers) {
  for (const m of matchers) {
    const found = rows.find((r) => {
      const s = r.metric?.sensor || '';
      return typeof m === 'string' ? s === m : m.test(s);
    });
    if (found) {
      const v = numVal(found);
      if (v != null) return { value: v, row: found };
    }
  }
  return null;
}

function parseCoreIndex(sensor) {
  const m = String(sensor || '').match(/Core\s*#(\d+)(?:\s*Thread\s*#(\d+))?/i);
  if (!m) return null;
  const core = Number(m[1]);
  const thread = m[2] ? Number(m[2]) : 0;
  return { core, thread, sortKey: core * 100 + thread };
}

function buildCpuSection(ohmByName, winCpuPct, winLogicalCores, thresholds) {
  const tempRows = ohmByName.get('ohm_cpu_celsius') || [];
  const wattRows = ohmByName.get('ohm_cpu_watts') || [];
  const loadRows = ohmByName.get('ohm_cpu_load_percent') || [];
  const hzRows = ohmByName.get('ohm_cpu_hertz') || [];

  const hardwareName =
    tempRows[0]?.metric?.hardware ||
    loadRows[0]?.metric?.hardware ||
    wattRows[0]?.metric?.hardware ||
    hzRows[0]?.metric?.hardware ||
    null;

  // Temperatures (prefer Tctl/Tdie or CPU Package, fallback to max reading)
  const primaryTemp = pickSensor(tempRows, [
    'Core (Tctl/Tdie)',
    'CPU Package',
    'Package',
    /tctl|tdie/i,
    /package/i,
  ]);
  const validTemps = tempRows
    .map((r) => ({ sensor: r.metric?.sensor || 'CPU', value: numVal(r) }))
    .filter((t) => t.value != null && t.value > 0 && t.value < 140);

  const tempC = primaryTemp
    ? round(primaryTemp.value, 1)
    : validTemps.length
      ? round(Math.max(...validTemps.map((t) => t.value)), 1)
      : null;

  const ccdRow = pickSensor(tempRows, ['CCD1 (Tdie)', /ccd/i]);
  const ccdTempC = ccdRow ? round(ccdRow.value, 1) : null;

  // Power (Package watts)
  const pkgWatt = pickSensor(wattRows, ['Package', 'CPU Package', /package/i]);
  let powerW = pkgWatt ? round(pkgWatt.value, 1) : null;
  if (powerW == null && wattRows.length) {
    const coreSum = wattRows
      .filter((r) => /core/i.test(r.metric?.sensor || ''))
      .reduce((acc, r) => acc + (numVal(r) || 0), 0);
    if (coreSum > 0) powerW = round(coreSum, 1);
  }

  // Load %
  const totalLoad = pickSensor(loadRows, ['CPU Total', /^Total$/i]);
  const loadPct = totalLoad ? round(totalLoad.value, 1) : winCpuPct != null ? round(winCpuPct, 1) : null;

  // Clocks (Hz -> MHz)
  const avgClockRow = pickSensor(hzRows, ['Cores (Average)', /average\)$/i]);
  const effClockRow = pickSensor(hzRows, ['Cores (Average Effective)', /average effective/i]);
  const coreClocks = new Map();
  const coreEffClocks = new Map();
  const rawCoreMhz = [];

  for (const r of hzRows) {
    const sensor = r.metric?.sensor || '';
    const v = numVal(r);
    if (v == null || v <= 0 || /bus speed/i.test(sensor)) continue;
    const mhz = v / 1e6;
    const idx = parseCoreIndex(sensor);
    if (!idx) continue;
    if (/effective/i.test(sensor)) {
      coreEffClocks.set(idx.core, round(mhz, 0));
    } else {
      coreClocks.set(idx.core, round(mhz, 0));
      rawCoreMhz.push(mhz);
    }
  }

  const clockMhz = avgClockRow
    ? round(avgClockRow.value / 1e6, 0)
    : rawCoreMhz.length
      ? round(rawCoreMhz.reduce((a, b) => a + b, 0) / rawCoreMhz.length, 0)
      : null;
  const effectiveClockMhz = effClockRow ? round(effClockRow.value / 1e6, 0) : null;
  const maxClockMhz = rawCoreMhz.length ? round(Math.max(...rawCoreMhz), 0) : clockMhz;

  // Per-core loads (CPU Core #1 .. #N)
  const cores = [];
  for (const r of loadRows) {
    const sensor = r.metric?.sensor || '';
    if (/total|max/i.test(sensor)) continue;
    const idx = parseCoreIndex(sensor);
    const v = numVal(r);
    if (!idx || v == null) continue;
    cores.push({
      id: idx.thread ? `c${idx.core}t${idx.thread}` : `c${idx.core}`,
      index: idx.core,
      thread: idx.thread || null,
      sortKey: idx.sortKey,
      label: idx.thread ? `#${idx.core}.${idx.thread}` : `#${idx.core}`,
      sensor,
      loadPct: round(Math.max(0, Math.min(100, v)), 1),
      clockMhz: coreClocks.get(idx.core) ?? null,
      effectiveClockMhz: coreEffClocks.get(idx.core) ?? null,
    });
  }
  cores.sort((a, b) => a.sortKey - b.sortKey);

  const tempLevel = sensorLevel(tempC, thresholds.cpuTempWarn, thresholds.cpuTempCrit);

  return {
    name: hardwareName || 'CPU',
    loadPct,
    tempC,
    ccdTempC,
    tempLevel,
    temps: validTemps.map((t) => ({
      sensor: t.sensor,
      value: round(t.value, 1),
      level: sensorLevel(t.value, thresholds.cpuTempWarn, thresholds.cpuTempCrit),
    })),
    powerW,
    clockMhz,
    effectiveClockMhz,
    maxClockMhz,
    coreCount: cores.length || winLogicalCores || null,
    cores: cores.map(({ sortKey, ...rest }) => rest),
  };
}

function collectGpuMetrics(ohmByName, suffix) {
  const out = [];
  for (const [name, rows] of ohmByName.entries()) {
    if (/^ohm_gpu(nvidia|amd|intel)_/.test(name) && name.endsWith(`_${suffix}`)) {
      out.push(...rows);
    }
  }
  return out;
}

function buildGpuSection(ohmByName, thresholds) {
  const tempRows = collectGpuMetrics(ohmByName, 'celsius');
  const wattRows = collectGpuMetrics(ohmByName, 'watts');
  const loadRows = collectGpuMetrics(ohmByName, 'load_percent');
  const byteRows = collectGpuMetrics(ohmByName, 'bytes');
  const rpmRows = collectGpuMetrics(ohmByName, 'revolutions_per_minute');
  const ctrlRows = collectGpuMetrics(ohmByName, 'control_percent');
  const hzRows = collectGpuMetrics(ohmByName, 'hertz');

  const hardwareName =
    tempRows[0]?.metric?.hardware ||
    loadRows[0]?.metric?.hardware ||
    wattRows[0]?.metric?.hardware ||
    byteRows[0]?.metric?.hardware ||
    null;

  if (!hardwareName && !tempRows.length && !loadRows.length && !wattRows.length && !byteRows.length) {
    return null;
  }

  const coreTemp = pickSensor(tempRows, ['GPU Core', 'GPU Temperature', /^Core$/i]);
  const hotspotTemp = pickSensor(tempRows, ['GPU Hot Spot', /hot\s*spot/i]);
  const memTemp = pickSensor(tempRows, ['GPU Memory Junction', /memory/i]);

  const powerRow = pickSensor(wattRows, ['GPU Package', 'GPU Total', /package|power|total/i]);

  const d3dRow = pickSensor(loadRows, ['D3D 3D']);
  const coreLoadRow = pickSensor(loadRows, ['GPU Core']);
  const memLoadRow = pickSensor(loadRows, ['GPU Memory', 'GPU Memory Controller']);
  const videoLoadRow = pickSensor(loadRows, ['GPU Video Engine', 'D3D Video Decode', 'D3D Video Encode']);

  // Primary GPU load: prefer GPU Core (hardware counter) or D3D 3D
  const loadPct = coreLoadRow
    ? round(coreLoadRow.value, 1)
    : d3dRow
      ? round(d3dRow.value, 1)
      : null;

  const vramUsedRow = pickSensor(byteRows, ['GPU Memory Used', 'D3D Dedicated Memory Used']);
  const vramTotalRow = pickSensor(byteRows, ['GPU Memory Total']);
  const vramFreeRow = pickSensor(byteRows, ['GPU Memory Free']);
  const vramUsedBytes = vramUsedRow ? Math.round(vramUsedRow.value) : null;
  const vramTotalBytes = vramTotalRow
    ? Math.round(vramTotalRow.value)
    : vramUsedBytes != null && vramFreeRow
      ? Math.round(vramUsedBytes + vramFreeRow.value)
      : null;
  const vramFreeBytes = vramFreeRow
    ? Math.round(vramFreeRow.value)
    : vramTotalBytes != null && vramUsedBytes != null
      ? Math.max(0, vramTotalBytes - vramUsedBytes)
      : null;
  const vramPct =
    vramUsedBytes != null && vramTotalBytes > 0 ? round((vramUsedBytes / vramTotalBytes) * 100, 1) : null;

  const coreClockRow = pickSensor(hzRows, ['GPU Core']);
  const memClockRow = pickSensor(hzRows, ['GPU Memory']);

  // Fans (join RPM and control % by sensor name)
  const ctrlBySensor = new Map();
  for (const r of ctrlRows) {
    const s = r.metric?.sensor || '';
    const v = numVal(r);
    if (s && v != null) ctrlBySensor.set(s, round(v, 0));
  }
  const fans = rpmRows
    .map((r) => {
      const sensor = r.metric?.sensor || 'GPU Fan';
      const rpm = numVal(r);
      return {
        name: sensor,
        hardware: r.metric?.hardware || hardwareName || 'GPU',
        rpm: rpm != null ? Math.round(rpm) : null,
        controlPct: ctrlBySensor.get(sensor) ?? null,
        kind: 'gpu',
      };
    })
    .filter((f) => f.rpm != null)
    .sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));

  const tempC = coreTemp ? round(coreTemp.value, 1) : null;
  const hotspotC = hotspotTemp ? round(hotspotTemp.value, 1) : null;
  const memJunctionC = memTemp ? round(memTemp.value, 1) : null;
  const hotspotLevel = sensorLevel(hotspotC ?? tempC, thresholds.gpuHotspotWarn, thresholds.gpuHotspotCrit);

  return {
    name: hardwareName || 'GPU',
    shortName: shortenGpuName(hardwareName || 'GPU'),
    loadPct,
    coreLoadPct: coreLoadRow ? round(coreLoadRow.value, 1) : null,
    d3d3dPct: d3dRow ? round(d3dRow.value, 1) : null,
    memLoadPct: memLoadRow ? round(memLoadRow.value, 1) : null,
    videoEnginePct: videoLoadRow ? round(videoLoadRow.value, 1) : null,
    tempC,
    hotspotC,
    hotspotLevel,
    memJunctionC,
    powerW: powerRow ? round(powerRow.value, 1) : null,
    vramUsedBytes,
    vramTotalBytes,
    vramFreeBytes,
    vramPct,
    coreClockMhz: coreClockRow ? round(coreClockRow.value / 1e6, 0) : null,
    memClockMhz: memClockRow ? round(memClockRow.value / 1e6, 0) : null,
    fans,
  };
}

function buildRamSection(ohmByName, winMemTotal, winMemAvail) {
  const byteRows = ohmByName.get('ohm_ram_bytes') || [];
  const loadRows = ohmByName.get('ohm_ram_load_percent') || [];
  const tempRows = ohmByName.get('ohm_ram_celsius') || [];

  const totalMemRows = byteRows.filter(
    (r) => (r.metric?.hardware || '') === 'Total Memory' || (r.metric?.hw_instance || '') === 'ram'
  );
  const usedRow = pickSensor(totalMemRows, ['Memory Used']);
  const availRow = pickSensor(totalMemRows, ['Memory Available']);

  let usedBytes = usedRow ? Math.round(usedRow.value) : null;
  let availBytes = availRow ? Math.round(availRow.value) : null;
  let totalBytes =
    usedBytes != null && availBytes != null ? usedBytes + availBytes : winMemTotal ? Math.round(winMemTotal) : null;

  if (usedBytes == null && winMemTotal != null && winMemAvail != null) {
    totalBytes = Math.round(winMemTotal);
    availBytes = Math.round(winMemAvail);
    usedBytes = Math.max(0, totalBytes - availBytes);
  }

  const ohmLoadRow = loadRows.find(
    (r) => (r.metric?.hardware || '') === 'Total Memory' || (r.metric?.hw_instance || '') === 'ram'
  );
  const usedPct =
    usedBytes != null && totalBytes > 0
      ? round((usedBytes / totalBytes) * 100, 1)
      : ohmLoadRow
        ? round(numVal(ohmLoadRow), 1)
        : null;

  // DIMM temperatures: exclude Thermal Sensor Limits & Resolution metadata sensors
  const dimms = tempRows
    .map((r) => {
      const sensor = r.metric?.sensor || '';
      const val = numVal(r);
      if (/limit|resolution/i.test(sensor)) return null;
      if (val == null || val <= 5 || val >= 130) return null;
      return {
        name: r.metric?.hardware || sensor,
        sensor,
        tempC: round(val, 1),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.sensor.localeCompare(b.sensor, 'de', { numeric: true }));

  if (totalBytes == null && usedBytes == null && dimms.length === 0) return null;

  return {
    usedBytes,
    availBytes,
    totalBytes,
    usedPct,
    dimms,
  };
}

function buildStorageSection(ohmByName, winDiskSizeRows, winDiskFreeRows, thresholds) {
  const tempRows = ohmByName.get('ohm_hdd_celsius') || [];
  const lifeRows = ohmByName.get('ohm_hdd_level_percent') || [];
  const byteRows = ohmByName.get('ohm_hdd_bytes') || [];
  const loadRows = ohmByName.get('ohm_hdd_load_percent') || [];
  const rateRows = ohmByName.get('ohm_hdd_bytes_per_second') || [];

  // Key physical drives by hardware + hw_instance (two identical SSD models have different hw_instance)
  const driveMap = new Map();
  const ensureDrive = (r) => {
    const hardware = r.metric?.hardware || 'Drive';
    const instance = r.metric?.hw_instance ?? '';
    const key = `${hardware}::${instance}`;
    if (!driveMap.has(key)) {
      driveMap.set(key, {
        id: key,
        name: hardware,
        instance,
        tempC: null,
        tempWarn: false,
        lifePct: null,
        totalBytes: null,
        freeBytes: null,
        usedBytes: null,
        usedPct: null,
        freePct: null,
        freeWarn: false,
        readBps: 0,
        writeBps: 0,
        activityPct: null,
      });
    }
    return driveMap.get(key);
  };

  for (const r of tempRows) {
    const sensor = r.metric?.sensor || '';
    const v = numVal(r);
    if (v == null || /warning|critical/i.test(sensor)) continue;
    if (sensor === 'Temperature' || (sensor === 'Temperature #1' && ensureDrive(r).tempC == null)) {
      const d = ensureDrive(r);
      if (sensor === 'Temperature' || d.tempC == null) {
        d.tempC = round(v, 1);
      }
    }
  }

  for (const r of lifeRows) {
    const sensor = r.metric?.sensor || '';
    const v = numVal(r);
    if (v == null) continue;
    const d = ensureDrive(r);
    if (/life|remaining/i.test(sensor)) {
      d.lifePct = round(v, 0);
    } else if (/used/i.test(sensor) && d.lifePct == null) {
      d.lifePct = round(Math.max(0, 100 - v), 0);
    }
  }

  for (const r of byteRows) {
    const sensor = r.metric?.sensor || '';
    const v = numVal(r);
    if (v == null) continue;
    const d = ensureDrive(r);
    if (sensor === 'Total Space') d.totalBytes = Math.round(v);
    else if (sensor === 'Free Space') d.freeBytes = Math.round(v);
  }

  for (const r of loadRows) {
    const sensor = r.metric?.sensor || '';
    const v = numVal(r);
    if (v == null) continue;
    const d = ensureDrive(r);
    if (sensor === 'Used Space' && d.usedPct == null) d.usedPct = round(v, 1);
    else if (sensor === 'Total Activity') d.activityPct = round(v, 1);
  }

  for (const r of rateRows) {
    const sensor = r.metric?.sensor || '';
    const v = numVal(r);
    if (v == null) continue;
    const d = ensureDrive(r);
    if (sensor === 'Read Rate') d.readBps = Math.round(Math.max(0, v));
    else if (sensor === 'Write Rate') d.writeBps = Math.round(Math.max(0, v));
  }

  const drives = Array.from(driveMap.values())
    .map((d) => {
      if (d.totalBytes != null && d.totalBytes > 0 && d.freeBytes != null) {
        d.usedBytes = Math.max(0, d.totalBytes - d.freeBytes);
        d.freePct = round((d.freeBytes / d.totalBytes) * 100, 1);
        d.usedPct = round((d.usedBytes / d.totalBytes) * 100, 1);
      } else if (d.usedPct != null) {
        d.freePct = round(Math.max(0, 100 - d.usedPct), 1);
      }
      d.tempWarn = d.tempC != null && d.tempC >= thresholds.ssdTempWarn;
      d.freeWarn = d.freePct != null && d.freePct < thresholds.diskFreePctWarn;
      return d;
    })
    .sort((a, b) => {
      const ia = Number(a.instance);
      const ib = Number(b.instance);
      if (Number.isFinite(ia) && Number.isFinite(ib) && ia !== ib) return ia - ib;
      return a.name.localeCompare(b.name, 'de', { numeric: true });
    });

  // Disambiguate duplicate model names (e.g. two identical 4TB SSDs) with #instance
  const nameCounts = new Map();
  for (const d of drives) nameCounts.set(d.name, (nameCounts.get(d.name) || 0) + 1);
  const seenNames = new Map();
  for (const d of drives) {
    if (nameCounts.get(d.name) > 1) {
      const idx = (seenNames.get(d.name) || 0) + 1;
      seenNames.set(d.name, idx);
      d.displayName = `${d.name} (#${idx})`;
    } else {
      d.displayName = d.name;
    }
  }

  // Logical Windows volumes (C:, D:, ...)
  const freeByVol = new Map();
  for (const r of winDiskFreeRows || []) {
    const vol = r.metric?.volume;
    const v = numVal(r);
    if (vol && v != null) freeByVol.set(vol, v);
  }
  const volumes = [];
  const seenVol = new Set();
  for (const r of winDiskSizeRows || []) {
    const vol = r.metric?.volume;
    const total = numVal(r);
    const free = freeByVol.get(vol);
    if (!vol || seenVol.has(vol) || total == null || total <= 0 || free == null) continue;
    seenVol.add(vol);
    const used = Math.max(0, total - free);
    const usedPct = round((used / total) * 100, 1);
    const freePct = round((free / total) * 100, 1);
    volumes.push({
      volume: vol,
      totalBytes: Math.round(total),
      freeBytes: Math.round(free),
      usedBytes: Math.round(used),
      usedPct,
      freePct,
      warn: freePct < thresholds.diskFreePctWarn,
    });
  }
  volumes.sort((a, b) => a.volume.localeCompare(b.volume));

  return { drives, volumes };
}

function buildNetworkSection(ohmByName, winRxBytesPerSec, winTxBytesPerSec) {
  const rateRows = ohmByName.get('ohm_nic_bytes_per_second') || [];
  const totalRows = ohmByName.get('ohm_nic_bytes') || [];
  const utilRows = ohmByName.get('ohm_nic_load_percent') || [];

  const nicMap = new Map();
  const ensureNic = (r) => {
    const hardware = r.metric?.hardware || 'Adapter';
    const instance = r.metric?.hw_instance || hardware;
    const key = `${hardware}::${instance}`;
    if (!nicMap.has(key)) {
      nicMap.set(key, {
        id: key,
        name: hardware,
        rxBytesPerSec: 0,
        txBytesPerSec: 0,
        rxBps: 0,
        txBps: 0,
        downloadedBytes: 0,
        uploadedBytes: 0,
        utilPct: null,
      });
    }
    return nicMap.get(key);
  };

  for (const r of rateRows) {
    const sensor = r.metric?.sensor || '';
    const v = numVal(r);
    if (v == null) continue;
    const n = ensureNic(r);
    if (/download/i.test(sensor)) {
      n.rxBytesPerSec = Math.max(0, v);
      n.rxBps = Math.round(n.rxBytesPerSec * 8);
    } else if (/upload/i.test(sensor)) {
      n.txBytesPerSec = Math.max(0, v);
      n.txBps = Math.round(n.txBytesPerSec * 8);
    }
  }

  for (const r of totalRows) {
    const sensor = r.metric?.sensor || '';
    const v = numVal(r);
    if (v == null) continue;
    const n = ensureNic(r);
    if (/download/i.test(sensor)) n.downloadedBytes = Math.round(Math.max(0, v));
    else if (/upload/i.test(sensor)) n.uploadedBytes = Math.round(Math.max(0, v));
  }

  for (const r of utilRows) {
    const v = numVal(r);
    if (v == null) continue;
    const n = ensureNic(r);
    n.utilPct = round(Math.max(0, v), 2);
  }

  const allNics = Array.from(nicMap.values());
  // Show only adapters with active traffic > 0; if completely idle at this instant, fall back to adapters with session traffic
  let active = allNics.filter((n) => n.rxBytesPerSec > 0 || n.txBytesPerSec > 0);
  if (active.length === 0) {
    active = allNics.filter((n) => n.downloadedBytes > 0 || n.uploadedBytes > 0);
  }
  active.sort((a, b) => (b.rxBytesPerSec + b.txBytesPerSec) - (a.rxBytesPerSec + a.txBytesPerSec) || (b.downloadedBytes + b.uploadedBytes) - (a.downloadedBytes + a.uploadedBytes));

  const adapters = active.map((n) => ({
    ...n,
    rxBytesPerSec: Math.round(n.rxBytesPerSec),
    txBytesPerSec: Math.round(n.txBytesPerSec),
  }));

  const hasOhmRate = rateRows.length > 0;
  const rxBytesPerSec = hasOhmRate
    ? Math.round(adapters.reduce((s, a) => s + a.rxBytesPerSec, 0))
    : winRxBytesPerSec != null
      ? Math.round(Math.max(0, winRxBytesPerSec))
      : null;
  const txBytesPerSec = hasOhmRate
    ? Math.round(adapters.reduce((s, a) => s + a.txBytesPerSec, 0))
    : winTxBytesPerSec != null
      ? Math.round(Math.max(0, winTxBytesPerSec))
      : null;

  return {
    rxBytesPerSec,
    txBytesPerSec,
    rxBps: rxBytesPerSec != null ? rxBytesPerSec * 8 : null,
    txBps: txBytesPerSec != null ? txBytesPerSec * 8 : null,
    adapters,
  };
}

function buildFansSection(ohmByName, gpu) {
  const rpmRows = ohmByName.get('ohm_superio_revolutions_per_minute') || [];
  const ctrlRows = ohmByName.get('ohm_superio_control_percent') || [];
  const tempRows = ohmByName.get('ohm_superio_celsius') || [];

  const ctrlMap = new Map();
  for (const r of ctrlRows) {
    const s = r.metric?.sensor || '';
    const v = numVal(r);
    if (s && v != null) ctrlMap.set(s, round(v, 0));
  }

  // Only board fans with RPM > 0 (hide unused headers reporting 0 RPM)
  const board = rpmRows
    .map((r) => {
      const sensor = r.metric?.sensor || 'Fan';
      const rpm = numVal(r);
      if (rpm == null || rpm <= 0) return null;
      return {
        name: sensor,
        hardware: r.metric?.hardware || 'Mainboard',
        rpm: Math.round(rpm),
        controlPct: ctrlMap.get(sensor) ?? null,
        kind: 'board',
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));

  const gpuFans = (gpu?.fans || []).filter((f) => (f.rpm || 0) > 0 || (f.controlPct || 0) > 0);
  const boardTemps = tempRows
    .map((r) => {
      const sensor = r.metric?.sensor || '';
      const v = numVal(r);
      if (!sensor || v == null || v <= 0 || v >= 130) return null;
      if (/^CPU Core$/i.test(sensor)) return null; // CPU already has its own dedicated card
      return {
        sensor,
        hardware: r.metric?.hardware || 'Mainboard',
        value: round(v, 1),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.sensor.localeCompare(b.sensor, 'de'));

  return {
    board,
    gpu: gpuFans,
    all: [...board, ...gpuFans],
    boardTemps,
  };
}

export function evaluatePcWarnings({ cpu, gpu, storage, thresholds }) {
  const warnings = [];

  if (cpu?.tempC != null) {
    if (cpu.tempC >= thresholds.cpuTempCrit) {
      warnings.push({
        key: 'cpu_temp',
        level: 'crit',
        kind: 'cpu_temp',
        label: 'CPU-Temperatur kritisch',
        value: cpu.tempC,
        threshold: thresholds.cpuTempCrit,
        text: `CPU ${cpu.tempC} °C (≥ ${thresholds.cpuTempCrit} °C)`,
      });
    } else if (cpu.tempC >= thresholds.cpuTempWarn) {
      warnings.push({
        key: 'cpu_temp',
        level: 'warn',
        kind: 'cpu_temp',
        label: 'CPU-Temperatur hoch',
        value: cpu.tempC,
        threshold: thresholds.cpuTempWarn,
        text: `CPU ${cpu.tempC} °C (≥ ${thresholds.cpuTempWarn} °C)`,
      });
    }
  }

  const gpuHotspot = gpu?.hotspotC ?? null;
  if (gpuHotspot != null) {
    if (gpuHotspot >= thresholds.gpuHotspotCrit) {
      warnings.push({
        key: 'gpu_hotspot',
        level: 'crit',
        kind: 'gpu_hotspot',
        label: 'GPU-Hotspot kritisch',
        value: gpuHotspot,
        threshold: thresholds.gpuHotspotCrit,
        text: `GPU Hotspot ${gpuHotspot} °C (≥ ${thresholds.gpuHotspotCrit} °C)`,
      });
    } else if (gpuHotspot >= thresholds.gpuHotspotWarn) {
      warnings.push({
        key: 'gpu_hotspot',
        level: 'warn',
        kind: 'gpu_hotspot',
        label: 'GPU-Hotspot hoch',
        value: gpuHotspot,
        threshold: thresholds.gpuHotspotWarn,
        text: `GPU Hotspot ${gpuHotspot} °C (≥ ${thresholds.gpuHotspotWarn} °C)`,
      });
    }
  }

  for (const d of storage?.drives || []) {
    if (d.tempC != null && d.tempC >= thresholds.ssdTempWarn) {
      warnings.push({
        key: `ssd_temp_${d.id}`,
        level: 'warn',
        kind: 'ssd_temp',
        label: `${d.displayName || d.name} warm`,
        value: d.tempC,
        threshold: thresholds.ssdTempWarn,
        text: `${d.displayName || d.name} ${d.tempC} °C (≥ ${thresholds.ssdTempWarn} °C)`,
      });
    }
  }

  // Prefer logical volumes (C:, D:, ...) for free-space warnings to avoid duplicate alerts with physical SSDs
  const volumes = storage?.volumes || [];
  if (volumes.length > 0) {
    for (const v of volumes) {
      if (v.freePct != null && v.freePct < thresholds.diskFreePctWarn) {
        warnings.push({
          key: `disk_free_${v.volume}`,
          level: v.freePct < 3 ? 'crit' : 'warn',
          kind: 'disk_free',
          label: `Laufwerk ${v.volume} fast voll`,
          value: v.freePct,
          threshold: thresholds.diskFreePctWarn,
          text: `Laufwerk ${v.volume} nur ${v.freePct}% frei (< ${thresholds.diskFreePctWarn}%)`,
        });
      }
    }
  } else {
    for (const d of storage?.drives || []) {
      if (d.freePct != null && d.freePct < thresholds.diskFreePctWarn) {
        warnings.push({
          key: `disk_free_${d.id}`,
          level: d.freePct < 3 ? 'crit' : 'warn',
          kind: 'disk_free',
          label: `${d.displayName || d.name} fast voll`,
          value: d.freePct,
          threshold: thresholds.diskFreePctWarn,
          text: `${d.displayName || d.name} nur ${d.freePct}% frei (< ${thresholds.diskFreePctWarn}%)`,
        });
      }
    }
  }

  // Critical alerts first
  warnings.sort((a, b) => (a.level === 'crit' ? 0 : 1) - (b.level === 'crit' ? 0 : 1));
  return warnings;
}

export async function getPcSnapshot({ bypassCache = false, promHostOverride = null } = {}) {
  const url = getPrometheusUrl();
  const pcCfg = getPcConfig();
  const promHost = promHostOverride || pcCfg.promHost;
  const pHost = escPromLabel(promHost);
  const cacheKey = `${url}|${promHost}|${pcCfg.promJob}|${pcCfg.hwJob}`;
  const now = Date.now();

  if (!bypassCache && !promHostOverride && pcCache.data && pcCache.key === cacheKey && now - pcCache.fetchedAt < PC_CACHE_TTL_MS) {
    return { ...pcCache.data, cached: true };
  }

  // First check Prometheus reachability and up status for this host
  const upRows = await promQuery(`up{host="${pHost}"}`);
  let winUp = false;
  let hwUp = false;
  for (const r of upRows) {
    const isUp = numVal(r) === 1;
    const job = r.metric?.job || '';
    if (job === pcCfg.hwJob || /_hw$/i.test(job)) {
      if (isUp) hwUp = true;
    } else if (job === pcCfg.promJob || isUp) {
      if (isUp) winUp = true;
    }
  }
  const online = winUp || hwUp;

  if (!online) {
    const lastSeenRows = await promQuery(
      `max(max_over_time(timestamp(up{host="${pHost}"}==1)[7d:2m]))`
    ).catch(() => []);
    const lastSeenTs = lastSeenRows[0] ? numVal(lastSeenRows[0]) : null;
    const lastSeenAgoSec =
      lastSeenTs != null ? Math.max(0, Math.floor(now / 1000 - lastSeenTs)) : null;

    const offlinePayload = {
      fetchedAt: new Date(now).toISOString(),
      cached: false,
      name: pcCfg.name,
      promHost,
      online: false,
      status: 'off',
      exporters: { windows: false, hw: false },
      uptimeSec: null,
      lastSeenTs: lastSeenTs != null ? Math.floor(lastSeenTs) : null,
      lastSeenAt: lastSeenTs != null ? new Date(lastSeenTs * 1000).toISOString() : null,
      lastSeenAgoSec,
      totalPowerW: null,
      thresholds: pcCfg.thresholds,
      warnings: [],
      cpu: null,
      gpu: null,
      ram: null,
      storage: { drives: [], volumes: [] },
      network: { rxBytesPerSec: null, txBytesPerSec: null, rxBps: null, txBps: null, adapters: [] },
      fans: { board: [], gpu: [], all: [], boardTemps: [] },
    };

    if (!promHostOverride) {
      pcCache = { key: cacheKey, fetchedAt: now, data: offlinePayload };
    }
    return offlinePayload;
  }

  const safeQ = (q) => promQuery(q).catch(() => []);

  const [
    ohmRows,
    uptimeRows,
    winCpuRows,
    winCoresRows,
    winMemTotalRows,
    winMemAvailRows,
    winDiskSizeRows,
    winDiskFreeRows,
    winNetRxRows,
    winNetTxRows,
  ] = await Promise.all([
    safeQ(`{__name__=~"ohm_.*",host="${pHost}"}`),
    safeQ(`time() - (windows_system_boot_time_timestamp{host="${pHost}"} or windows_system_system_up_time{host="${pHost}"})`),
    safeQ(`100 - (avg by (host) (rate(windows_cpu_time_seconds_total{mode="idle",host="${pHost}"}[2m])) * 100) or 100 - (avg by (host) (rate(windows_cpu_time_total{mode="idle",host="${pHost}"}[2m])) * 100)`),
    safeQ(`windows_cpu_logical_processor{host="${pHost}"}`),
    safeQ(`windows_memory_physical_total_bytes{host="${pHost}"} or windows_cs_physical_memory_bytes{host="${pHost}"}`),
    safeQ(`windows_memory_available_bytes{host="${pHost}"} or windows_os_physical_memory_free_bytes{host="${pHost}"}`),
    safeQ(`windows_logical_disk_size_bytes{host="${pHost}",volume!~"HarddiskVolume.*"}`),
    safeQ(`windows_logical_disk_free_bytes{host="${pHost}",volume!~"HarddiskVolume.*"}`),
    safeQ(`sum by (host) (rate(windows_net_bytes_received_total{host="${pHost}"}[2m]))`),
    safeQ(`sum by (host) (rate(windows_net_bytes_sent_total{host="${pHost}"}[2m]))`),
  ]);

  const ohmByName = new Map();
  for (const r of ohmRows) {
    const n = r.metric?.__name__;
    if (!n) continue;
    if (!ohmByName.has(n)) ohmByName.set(n, []);
    ohmByName.get(n).push(r);
  }

  const uptimeSec = uptimeRows[0] ? round(numVal(uptimeRows[0]), 0) : null;
  const winCpuPct = winCpuRows[0] ? numVal(winCpuRows[0]) : null;
  const winLogicalCores = winCoresRows[0] ? Math.round(numVal(winCoresRows[0]) || 0) || null : null;
  const winMemTotal = winMemTotalRows[0] ? numVal(winMemTotalRows[0]) : null;
  const winMemAvail = winMemAvailRows[0] ? numVal(winMemAvailRows[0]) : null;
  const winRxBytesPerSec = winNetRxRows[0] ? numVal(winNetRxRows[0]) : null;
  const winTxBytesPerSec = winNetTxRows[0] ? numVal(winNetTxRows[0]) : null;

  const cpu = buildCpuSection(ohmByName, winCpuPct, winLogicalCores, pcCfg.thresholds);
  const gpu = buildGpuSection(ohmByName, pcCfg.thresholds);
  const ram = buildRamSection(ohmByName, winMemTotal, winMemAvail);
  const storage = buildStorageSection(ohmByName, winDiskSizeRows, winDiskFreeRows, pcCfg.thresholds);
  const network = buildNetworkSection(ohmByName, winRxBytesPerSec, winTxBytesPerSec);
  const fans = buildFansSection(ohmByName, gpu);

  const hasPower = cpu?.powerW != null || gpu?.powerW != null;
  const totalPowerW = hasPower ? round((cpu?.powerW || 0) + (gpu?.powerW || 0), 1) : null;
  const warnings = evaluatePcWarnings({ cpu, gpu, storage, thresholds: pcCfg.thresholds });

  const payload = {
    fetchedAt: new Date(now).toISOString(),
    cached: false,
    name: pcCfg.name,
    promHost,
    online: true,
    status: 'up',
    exporters: { windows: winUp, hw: hwUp },
    uptimeSec,
    lastSeenTs: Math.floor(now / 1000),
    lastSeenAt: new Date(now).toISOString(),
    lastSeenAgoSec: 0,
    totalPowerW,
    thresholds: pcCfg.thresholds,
    warnings,
    cpu,
    gpu,
    ram,
    storage,
    network,
    fans,
  };

  if (!promHostOverride) {
    pcCache = { key: cacheKey, fetchedAt: now, data: payload };
  }
  return payload;
}

export async function getPcHistory({ range = '1h', bypassCache = false, promHostOverride = null } = {}) {
  const rangeSpec = PC_HISTORY_RANGES[range];
  if (!rangeSpec) {
    const err = new Error(`Ungültiger Zeitraum '${range}' (erlaubt: ${Object.keys(PC_HISTORY_RANGES).join(', ')})`);
    err.status = 400;
    throw err;
  }

  const url = getPrometheusUrl();
  const pcCfg = getPcConfig();
  const promHost = promHostOverride || pcCfg.promHost;
  const pHost = escPromLabel(promHost);
  const cacheKey = `${url}|${promHost}|${range}`;
  const now = Date.now();

  if (!bypassCache && !promHostOverride) {
    const hit = historyCache.get(cacheKey);
    if (hit && now - hit.fetchedAt < HISTORY_CACHE_TTL_MS) {
      return { ...hit.data, cached: true };
    }
  }

  const endSec = Math.floor(now / 1000);
  const startSec = endSec - rangeSpec.seconds;
  const step = rangeSpec.step;

  const queries = [
    {
      key: 'cpuTemp',
      query: `max(ohm_cpu_celsius{host="${pHost}",sensor=~"Core \\\\(Tctl/Tdie\\\\)|CPU Package|Package"}) or max(ohm_cpu_celsius{host="${pHost}"})`,
    },
    {
      key: 'gpuTemp',
      query: `max({__name__=~"ohm_gpu(nvidia|amd|intel)_celsius",host="${pHost}",sensor=~"GPU Core|GPU Temperature"})`,
    },
    {
      key: 'gpuHotspot',
      query: `max({__name__=~"ohm_gpu(nvidia|amd|intel)_celsius",host="${pHost}",sensor=~"GPU Hot Spot|.*Hot Spot.*"})`,
    },
    {
      key: 'cpuPower',
      query: `max(ohm_cpu_watts{host="${pHost}",sensor=~"Package|CPU Package"})`,
    },
    {
      key: 'gpuPower',
      query: `max({__name__=~"ohm_gpu(nvidia|amd|intel)_watts",host="${pHost}",sensor=~"GPU Package|GPU Total|.*Package.*"})`,
    },
    {
      key: 'cpuLoad',
      query: `max(ohm_cpu_load_percent{host="${pHost}",sensor="CPU Total"}) or (100 - avg(rate(windows_cpu_time_seconds_total{mode="idle",host="${pHost}"}[2m])) * 100)`,
    },
    {
      key: 'gpuLoad',
      query: `max({__name__=~"ohm_gpu(nvidia|amd|intel)_load_percent",host="${pHost}",sensor="GPU Core"}) or max({__name__=~"ohm_gpu(nvidia|amd|intel)_load_percent",host="${pHost}",sensor="D3D 3D"})`,
    },
    {
      key: 'vramPct',
      query: `(max({__name__=~"ohm_gpu(nvidia|amd|intel)_bytes",host="${pHost}",sensor="GPU Memory Used"}) / max({__name__=~"ohm_gpu(nvidia|amd|intel)_bytes",host="${pHost}",sensor="GPU Memory Total"})) * 100`,
    },
    {
      key: 'vramUsedGb',
      query: `max({__name__=~"ohm_gpu(nvidia|amd|intel)_bytes",host="${pHost}",sensor="GPU Memory Used"}) / 1073741824`,
    },
  ];

  // Verify Prometheus reachability on first call or let Promise.all fail if ALL fail
  let succeeded = 0;
  let lastErr = null;
  const results = await Promise.all(
    queries.map((q) =>
      promQueryRange(q.query, startSec, endSec, step)
        .then((rows) => {
          succeeded += 1;
          return rows;
        })
        .catch((err) => {
          lastErr = err;
          return [];
        })
    )
  );

  if (succeeded === 0 && lastErr) {
    throw lastErr;
  }

  const tsMap = new Map();
  queries.forEach((q, idx) => {
    const row = results[idx]?.[0];
    for (const [tsRaw, valRaw] of row?.values || []) {
      const ts = Number(tsRaw);
      const val = Number(valRaw);
      if (!Number.isFinite(ts) || !Number.isFinite(val)) continue;
      let pt = tsMap.get(ts);
      if (!pt) {
        pt = { ts };
        tsMap.set(ts, pt);
      }
      pt[q.key] = round(val, 1);
    }
  });

  const points = Array.from(tsMap.values())
    .sort((a, b) => a.ts - b.ts)
    .map((pt) => {
      if (pt.cpuPower != null || pt.gpuPower != null) {
        pt.totalPower = round((pt.cpuPower || 0) + (pt.gpuPower || 0), 1);
      }
      return pt;
    });

  const payload = {
    fetchedAt: new Date(now).toISOString(),
    cached: false,
    name: pcCfg.name,
    promHost,
    range,
    step,
    thresholds: pcCfg.thresholds,
    points,
    charts: {
      temps: {
        label: 'Temperaturen',
        unit: '°C',
        series: [
          { key: 'cpuTemp', name: 'CPU', color: 'acc' },
          { key: 'gpuTemp', name: 'GPU', color: 'acc2' },
          { key: 'gpuHotspot', name: 'GPU Hotspot', color: 'warn' },
        ],
        points: points.filter((p) => p.cpuTemp != null || p.gpuTemp != null || p.gpuHotspot != null),
      },
      power: {
        label: 'Leistung',
        unit: 'W',
        series: [
          { key: 'totalPower', name: 'Gesamt', color: 'acc' },
          { key: 'gpuPower', name: 'GPU', color: 'acc2' },
          { key: 'cpuPower', name: 'CPU', color: 'warn' },
        ],
        points: points.filter((p) => p.cpuPower != null || p.gpuPower != null || p.totalPower != null),
      },
      load: {
        label: 'Auslastung & VRAM',
        unit: '%',
        series: [
          { key: 'cpuLoad', name: 'CPU Last', color: 'acc' },
          { key: 'gpuLoad', name: 'GPU Last', color: 'acc2' },
          { key: 'vramPct', name: 'VRAM', color: 'txt2' },
        ],
        points: points.filter((p) => p.cpuLoad != null || p.gpuLoad != null || p.vramPct != null),
      },
    },
  };

  if (!promHostOverride) {
    historyCache.set(cacheKey, { fetchedAt: now, data: payload });
    if (historyCache.size > 30) {
      const oldest = historyCache.keys().next().value;
      if (oldest) historyCache.delete(oldest);
    }
  }
  return payload;
}
