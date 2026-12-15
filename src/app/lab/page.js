'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Cpu,
  HardDrive,
  Monitor,
  Network,
  RefreshCw,
  Router as RouterIcon,
  Server,
  Thermometer,
  Shield,
  Zap,
} from 'lucide-react';
import { LoadingState, ErrorState } from '@/components/States';
import { SystemSubnav } from '@/components/SystemSubnav';
import { LabSparkline, LabDetailChart } from '@/components/LabCharts';
import { useSiteConfig } from '@/components/SiteConfigProvider';

const AUTO_REFRESH_MS = 15000;

const RANGES = [
  { key: '1h', label: '1h' },
  { key: '24h', label: '24h' },
  { key: '7d', label: '7d' },
];

function fmtBytes(bytes) {
  if (bytes == null || !Number.isFinite(bytes)) return '–';
  const abs = Math.abs(bytes);
  if (abs >= 1024 ** 4) return `${(bytes / 1024 ** 4).toFixed(2).replace('.', ',')} TB`;
  if (abs >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
  if (abs >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  if (abs >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${Math.round(bytes)} B`;
}

function fmtBps(bps) {
  if (bps == null || !Number.isFinite(bps)) return '–';
  const mbps = bps / 1e6;
  if (mbps >= 100) return `${mbps.toFixed(0)} Mbit/s`;
  if (mbps >= 1) return `${mbps.toFixed(1).replace('.', ',')} Mbit/s`;
  const kbps = bps / 1e3;
  if (kbps >= 1) return `${kbps.toFixed(0)} kbit/s`;
  return `${Math.round(bps)} bit/s`;
}

function fmtUptime(sec) {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return '–';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} m`;
  return `${m} min`;
}

function fmtPct(v) {
  if (v == null || !Number.isFinite(v)) return '–';
  return `${Math.round(v)}%`;
}

function statusMeta(status) {
  switch (status) {
    case 'up':
      return { led: 'up', tag: 'acc2', label: 'Online', cardState: 'up' };
    case 'off':
      return { led: '', tag: '', label: 'Aus', cardState: undefined };
    case 'no_data':
      return { led: 'warn', tag: 'warn', label: 'Keine Daten', cardState: 'warn' };
    default:
      return { led: 'down', tag: 'down', label: 'Offline', cardState: 'down' };
  }
}

function deviceIcon(device) {
  if (device.type === 'gpu_server' || device.role === 'ai') return Cpu;
  if (device.type === 'router' || device.role === 'network') return RouterIcon;
  if (device.type === 'windows' || device.role === 'workstation') return Monitor;
  return Server;
}

function warnThresholdFor(metric, thresholds) {
  if (metric === 'gpu_temp') return thresholds?.gpuTempWarn ?? 80;
  if (metric === 'temp') return thresholds?.cpuTempWarn ?? 85;
  return null;
}

function hasDeviceWarning(d, thresholds) {
  const cpuWarn = thresholds?.cpuTempWarn ?? 85;
  if (d.cpuTempC != null && d.cpuTempC > cpuWarn) return true;
  if ((d.disks || []).some((dk) => dk.warn)) return true;
  if ((d.gpus || []).some((g) => g.tempWarn)) return true;
  if (d.pcGpu?.tempWarn) return true;
  return false;
}

function DeviceCard({ device, thresholds, onSelectChart }) {
  const Icon = deviceIcon(device);
  const st = statusMeta(device.status);
  const warn = device.status === 'up' && hasDeviceWarning(device, thresholds);
  const cardState = warn ? 'warn' : st.cardState;
  const isRouter = device.type === 'router';
  const isGpuServer = device.type === 'gpu_server';
  const isWindowsPc = device.type === 'windows';

  const maxTalkerBytes = Math.max(...(device.topTalkers || []).map((t) => t.bytes), 1);
  const endpointStr = device.ips?.[0]
    ? `${device.ips[0]}${device.exporterPort ? `:${device.exporterPort}` : ''}`
    : null;

  return (
    <article className="lx-block flex flex-col gap-4" data-st={cardState} data-host={device.id}>
      {/* Kopf */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Icon size={18} strokeWidth={1.6} className="text-[var(--txt2)] shrink-0" aria-hidden="true" />
            <h3 className="truncate">
              {isWindowsPc ? (
                <Link href="/pc" data-track="lab-pc-link" className="hover:text-[var(--acc)] transition-colors">
                  {device.name}
                </Link>
              ) : (
                device.name
              )}
            </h3>
            <span className={`lx-tag ${st.tag}`}>
              <span className={`lx-led ${st.led}`} aria-hidden="true" />
              <span>{st.label}</span>
            </span>
            {warn && (
              <span className="lx-tag warn">
                <AlertTriangle size={11} strokeWidth={1.8} aria-hidden="true" />
                <span>Schwelle</span>
              </span>
            )}
            {isWindowsPc && (
              <Link href="/pc" data-track="lab-pc-link" className="lx-link text-[12px]">
                PC-Telemetrie →
              </Link>
            )}
          </div>
          <span className="lx-meta mt-1">
            {device.subtitle}
            {device.ips?.[0] && <> · <span className="lx-num">{device.ips[0]}</span></>}
            {device.uptimeSec != null && (
              <> · <span className="whitespace-nowrap">Uptime <span className="lx-num">{fmtUptime(device.uptimeSec)}</span></span></>
            )}
          </span>
        </div>

        {device.status === 'up' && (
          <LabSparkline
            data={isRouter && device.sparklines?.wan?.length ? device.sparklines.wan : device.sparklines?.cpu}
            color={isRouter ? 'acc' : 'acc2'}
            unit={isRouter ? 'Mbit/s' : '%'}
            label={isRouter ? `${device.name} WAN-Verlauf` : `${device.name} CPU-Verlauf`}
            onClick={() => onSelectChart(device.id, isRouter ? 'wan' : 'cpu')}
          />
        )}
      </div>

      {/* Zustand: Aus / Keine Daten / Offline */}
      {device.status === 'off' && (
        <div className="lx-note">
          <Monitor size={18} strokeWidth={1.6} className="text-[var(--dim)] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {device.name} ist gerade aus{endpointStr ? <> (<span className="lx-num">{endpointStr}</span>)</> : ''}. Sobald er läuft und{' '}
            <code className="text-[var(--txt)]">windows_exporter</code> aktiv ist, erscheinen CPU, RAM, Laufwerke und Verlauf automatisch.
          </span>
        </div>
      )}

      {device.status === 'no_data' && (
        <div className="lx-note">
          <RouterIcon size={18} strokeWidth={1.6} className="text-[var(--dim)] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Noch keine Daten vom {device.name}{endpointStr ? <> (<span className="lx-num">{endpointStr}</span>)</> : ''}. Scrape-Job ist aktiv — Daten erscheinen automatisch, sobald der Exporter antwortet.
          </span>
        </div>
      )}

      {device.status === 'down' && (
        <div className="lx-note">
          <AlertTriangle size={18} strokeWidth={1.6} className="text-[var(--down)] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Exporter nicht erreichbar. Prüfe Ziel und Dienst in der Target-Liste unten.
          </span>
        </div>
      )}

      {/* Aktive Kennzahlen (CPU, RAM, Load, Netz) */}
      {device.status === 'up' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* CPU */}
            <div>
              <div className="flex items-baseline justify-between gap-2 text-[13px] mb-1.5">
                <button
                  type="button"
                  onClick={() => onSelectChart(device.id, 'cpu')}
                  className="text-[var(--txt2)] hover:text-[var(--acc)] transition-colors cursor-pointer text-left"
                >
                  CPU{device.cpuCores ? ` (${device.cpuCores} Threads)` : ''}
                </button>
                <span className="lx-num text-[var(--txt)] font-medium">{fmtPct(device.cpuPct)}</span>
              </div>
              <div
                className={`lx-bar ${device.cpuPct > 90 ? 'warn' : ''}`}
                role="progressbar"
                aria-label={`${device.name} CPU`}
                aria-valuenow={Math.round(device.cpuPct || 0)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <i style={{ width: `${Math.min(100, Math.max(0, device.cpuPct || 0))}%` }} />
              </div>
              {device.load && device.load.l1 != null && (
                <div className="lx-meta mt-1.5">
                  Load{' '}
                  <span className="lx-num text-[var(--txt2)]">
                    {device.load.l1.toFixed(2)} · {device.load.l5?.toFixed(2) ?? '–'} · {device.load.l15?.toFixed(2) ?? '–'}
                  </span>
                </div>
              )}
            </div>

            {/* RAM */}
            <div>
              <div className="flex items-baseline justify-between gap-2 text-[13px] mb-1.5">
                <button
                  type="button"
                  onClick={() => onSelectChart(device.id, 'ram')}
                  className="text-[var(--txt2)] hover:text-[var(--acc)] transition-colors cursor-pointer text-left"
                >
                  RAM
                </button>
                <span className="lx-num text-[var(--txt)] font-medium">
                  {device.ram ? fmtPct(device.ram.usedPct) : '–'}
                </span>
              </div>
              <div
                className={`lx-bar ${device.ram?.usedPct > 90 ? 'warn' : ''}`}
                role="progressbar"
                aria-label={`${device.name} RAM`}
                aria-valuenow={Math.round(device.ram?.usedPct || 0)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <i style={{ width: `${Math.min(100, Math.max(0, device.ram?.usedPct || 0))}%` }} />
              </div>
              {device.ram && (
                <div className="lx-meta mt-1.5">
                  <span className="lx-num text-[var(--txt2)]">
                    {fmtBytes(device.ram.usedBytes)} / {fmtBytes(device.ram.totalBytes)}
                  </span>
                  {device.net && (device.net.rxBps != null || device.net.txBps != null) && (
                    <> · ↓ <span className="lx-num">{fmtBps(device.net.rxBps)}</span> ↑ <span className="lx-num">{fmtBps(device.net.txBps)}</span></>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Windows PC: CPU-Temp, GPU-Last/Temp, Gesamt-Watt + Link zu /pc */}
          {isWindowsPc && (device.cpuTempC != null || device.pcGpu || device.totalPowerW != null) && (
            <div className="pt-3 border-t border-[var(--line)]">
              <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--dim)]">
                  <Zap size={14} strokeWidth={1.6} aria-hidden="true" />
                  <span>Hardware-Telemetrie</span>
                </span>
                <Link href="/pc" data-track="lab-pc-link" className="lx-link text-[12px]">
                  Alle Sensoren auf /pc →
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[13px]">
                <div>
                  <span className="lx-meta">CPU-Temp</span>
                  <div className={`lx-num text-[16px] font-medium ${device.cpuTempC != null && device.cpuTempC >= (thresholds?.cpuTempWarn ?? 85) ? 'text-[var(--warn)]' : 'text-[var(--txt)]'}`}>
                    {device.cpuTempC != null ? `${device.cpuTempC.toFixed(1).replace('.', ',')} °C` : '–'}
                  </div>
                </div>
                <div>
                  <span className="lx-meta truncate" title={device.pcGpu?.fullName || 'GPU'}>
                    {device.pcGpu?.name ? `GPU · ${device.pcGpu.name}` : 'GPU'}
                  </span>
                  <div className={`lx-num text-[16px] font-medium ${device.pcGpu?.tempWarn ? 'text-[var(--warn)]' : 'text-[var(--txt)]'}`}>
                    {device.pcGpu
                      ? `${device.pcGpu.loadPct != null ? `${device.pcGpu.loadPct}%` : '–'} · ${device.pcGpu.tempC != null ? `${Math.round(device.pcGpu.tempC)} °C` : '–'}`
                      : '–'}
                  </div>
                </div>
                <div>
                  <span className="lx-meta">Gesamt-Watt</span>
                  <div className="lx-num text-[16px] font-medium text-[var(--txt)]">
                    {device.totalPowerW != null ? `${device.totalPowerW} W` : '–'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Temperaturen */}
          {device.temperatures && device.temperatures.length > 0 && (
            <div className="pt-3 border-t border-[var(--line)]">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--dim)]">
                  <Thermometer size={14} strokeWidth={1.6} aria-hidden="true" />
                  <span>Temperaturen</span>
                </span>
                <button
                  type="button"
                  onClick={() => onSelectChart(device.id, 'temp')}
                  className="lx-link text-[12px]"
                >
                  Verlauf →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2">
                {device.temperatures.map((t) => (
                  <div key={t.label} className="flex items-baseline justify-between gap-2 text-[13px]">
                    <span className="text-[var(--txt2)] truncate">{t.label}</span>
                    <span className={`lx-num shrink-0 font-medium inline-flex items-center gap-1 ${t.warn ? 'text-[var(--warn)]' : 'text-[var(--txt)]'}`}>
                      {t.warn && <AlertTriangle size={12} strokeWidth={1.8} aria-hidden="true" />}
                      {t.value.toFixed(1).replace('.', ',')} °C
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Disks je Mount */}
          {device.disks && device.disks.length > 0 && (
            <div className="pt-3 border-t border-[var(--line)]">
              <div className="flex items-center gap-1.5 text-[13px] text-[var(--dim)] mb-2">
                <HardDrive size={14} strokeWidth={1.6} aria-hidden="true" />
                <span>Speicher ({device.disks.length})</span>
              </div>
              <div className="space-y-2.5">
                {device.disks.map((dk) => (
                  <div key={dk.mount}>
                    <div className="flex items-baseline justify-between gap-2 text-[13px] mb-1">
                      <span className="lx-num text-[var(--txt)] truncate" title={`${dk.mount}${dk.fstype ? ` (${dk.fstype})` : ''}`}>
                        {dk.mount}
                      </span>
                      <span className="lx-num text-[12px] shrink-0 flex items-center gap-2">
                        <span className="text-[var(--dim)]">
                          {fmtBytes(dk.usedBytes)} / {fmtBytes(dk.totalBytes)}
                        </span>
                        <span className={`font-medium ${dk.warn ? 'text-[var(--warn)]' : 'text-[var(--txt)]'}`}>
                          {dk.usedPct.toFixed(0)}%
                        </span>
                      </span>
                    </div>
                    <div
                      className={`lx-bar plain ${dk.warn ? 'warn' : ''}`}
                      role="progressbar"
                      aria-label={`${device.name} ${dk.mount}`}
                      aria-valuenow={Math.round(dk.usedPct)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <i style={{ width: `${Math.min(100, Math.max(0, dk.usedPct))}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* GPU Server: GPUs */}
          {isGpuServer && (
            <div className="pt-3 border-t border-[var(--line)]">
              <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--dim)]">
                  <Cpu size={14} strokeWidth={1.6} aria-hidden="true" />
                  <span>GPUs ({device.gpus?.length || 0})</span>
                </span>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => onSelectChart(device.id, 'gpu_temp')} className="lx-link text-[12px]">
                    Temp →
                  </button>
                  <button type="button" onClick={() => onSelectChart(device.id, 'gpu_util')} className="lx-link text-[12px]">
                    Last →
                  </button>
                  <button type="button" onClick={() => onSelectChart(device.id, 'gpu_power')} className="lx-link text-[12px]">
                    Watt →
                  </button>
                </div>
              </div>

              {!device.gpuExporterUp ? (
                <p className="text-[13px] text-[var(--warn)]">nvidia_gpu_exporter (:9835) antwortet nicht.</p>
              ) : device.gpus.length === 0 ? (
                <p className="text-[13px] text-[var(--dim)]">Keine GPU-Metriken gemeldet.</p>
              ) : (
                <ul className="lx-list">
                  {device.gpus.map((g) => (
                    <li key={g.uuid} className="py-2.5">
                      <div className="flex items-baseline justify-between gap-2 text-[13px] mb-1.5 flex-wrap">
                        <span className="text-[var(--txt)] font-medium">
                          GPU {g.index} · {g.name}
                        </span>
                        <span className="lx-num text-[12px] flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[var(--txt2)]">
                          <span className={g.tempWarn ? 'text-[var(--warn)] font-semibold' : 'text-[var(--txt)]'}>
                            {g.tempC != null ? `${g.tempC} °C` : '–'}
                          </span>
                          <span>Last {g.utilPct != null ? `${g.utilPct}%` : '–'}</span>
                          <span>{g.powerW != null ? `${g.powerW.toFixed(0)} W` : '–'}</span>
                          <span>Lüfter {g.fanPct != null ? `${g.fanPct}%` : '–'}</span>
                        </span>
                      </div>
                      <div
                        className={`lx-bar ${g.tempWarn ? 'warn' : ''}`}
                        role="progressbar"
                        aria-label={`GPU ${g.index} VRAM`}
                        aria-valuenow={Math.round(g.vramPct || 0)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <i style={{ width: `${Math.min(100, Math.max(0, g.vramPct || 0))}%` }} />
                      </div>
                      <div className="lx-meta mt-1 flex justify-between gap-2">
                        <span className="lx-num">
                          VRAM {fmtBytes(g.vramUsedBytes)} / {fmtBytes(g.vramTotalBytes)} ({g.vramPct != null ? `${g.vramPct.toFixed(0)}%` : '–'})
                        </span>
                        {g.powerLimitW && (
                          <span className="lx-num">Limit {g.powerLimitW} W</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Router: WAN, Subnetze, Top-Talker, DNS */}
          {isRouter && (
            <>
              {/* WAN-Leitungen */}
              <div className="pt-3 border-t border-[var(--line)]">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--dim)]">
                    <Network size={14} strokeWidth={1.6} aria-hidden="true" />
                    <span>WAN-Leitungen</span>
                  </span>
                  <button type="button" onClick={() => onSelectChart(device.id, 'wan')} className="lx-link text-[12px]">
                    Verlauf →
                  </button>
                </div>
                <ul className="lx-list">
                  {(device.wan || []).map((w) => (
                    <li key={w.id} className="py-2 flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`lx-led ${w.online === true ? 'up' : w.online === false ? 'down' : ''}`}
                          aria-hidden="true"
                        />
                        <span className="text-[14px] font-medium text-[var(--txt)]">{w.name}</span>
                        <span className="lx-meta inline">
                          {w.detail} · <span className="lx-num">{w.device}</span>
                        </span>
                      </div>
                      <div className="text-right lx-num text-[13px]">
                        <div className="text-[var(--txt)]">
                          ↓ {fmtBps(w.rxBps)} · ↑ {fmtBps(w.txBps)}
                        </div>
                        <div className="text-[12px] text-[var(--dim)]">
                          24h: {fmtBytes(w.total24hBytes)}
                          {w.uptimeSec != null ? ` · up ${fmtUptime(w.uptimeSec)}` : ''}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Traffic pro Subnetz */}
              <div className="pt-3 border-t border-[var(--line)]">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[13px] text-[var(--dim)]">Traffic pro Subnetz</span>
                  <button type="button" onClick={() => onSelectChart(device.id, 'subnets')} className="lx-link text-[12px]">
                    Verlauf →
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="border-b border-[var(--line2)] text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--dim)]">
                        <th className="py-2 pr-3 font-medium">Subnetz</th>
                        <th className="py-2 px-2 font-medium text-right">Jetzt ↓ / ↑</th>
                        <th className="py-2 pl-2 font-medium text-right">24h gesamt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(device.subnets || []).map((s) => (
                        <tr key={s.id} className="border-b border-[var(--line)] last:border-b-0">
                          <td className="py-2 pr-3">
                            <span className="font-medium text-[var(--txt)]">{s.name}</span>
                            <span className="lx-meta lx-num">{s.device} · {s.cidr}</span>
                          </td>
                          <td className="py-2 px-2 text-right lx-num text-[var(--txt2)] whitespace-nowrap">
                            {fmtBps(s.rxBps)} / {fmtBps(s.txBps)}
                          </td>
                          <td className="py-2 pl-2 text-right lx-num text-[var(--txt)] whitespace-nowrap">
                            {fmtBytes(s.total24hBytes)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Top-Talker (nat_traffic) */}
              {device.topTalkers && device.topTalkers.length > 0 && (
                <div className="pt-3 border-t border-[var(--line)]">
                  <div className="text-[13px] text-[var(--dim)] mb-2">Top-Talker (aktive NAT-Flows)</div>
                  <div className="space-y-2">
                    {device.topTalkers.slice(0, 6).map((t) => {
                      const pct = Math.max(4, Math.round((t.bytes / maxTalkerBytes) * 100));
                      return (
                        <div key={t.ip}>
                          <div className="flex justify-between gap-2 text-[13px] mb-1">
                            <span className="truncate">
                              <span className="lx-num text-[var(--txt)]">{t.ip}</span>
                              {t.label && <span className="text-[var(--dim)]"> · {t.label}</span>}
                            </span>
                            <span className="lx-num text-[var(--txt2)] shrink-0">{fmtBytes(t.bytes)}</span>
                          </div>
                          <div className="lx-bar plain acc">
                            <i style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* DNS / Adblock */}
              <div className="pt-3 border-t border-[var(--line)]">
                <div className="flex items-center gap-1.5 text-[13px] text-[var(--dim)] mb-1.5">
                  <Shield size={14} strokeWidth={1.6} aria-hidden="true" />
                  <span>DNS &amp; Adblock</span>
                </div>
                {device.dns ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[13px]">
                    {device.dns.queriesTotal != null && (
                      <div>
                        <div className="lx-num text-[16px] text-[var(--txt)] font-medium">
                          {Math.round(device.dns.queriesTotal).toLocaleString('de-DE')}
                        </div>
                        <span className="lx-meta">DNS-Anfragen</span>
                      </div>
                    )}
                    {device.dns.blockedTotal != null && (
                      <div>
                        <div className="lx-num text-[16px] text-[var(--acc2)] font-medium">
                          {Math.round(device.dns.blockedTotal).toLocaleString('de-DE')}
                          {device.dns.blockedPct != null ? ` (${device.dns.blockedPct}%)` : ''}
                        </div>
                        <span className="lx-meta">Geblockt</span>
                      </div>
                    )}
                    {device.dns.blockedDomains != null && (
                      <div>
                        <div className="lx-num text-[16px] text-[var(--txt)] font-medium">
                          {Math.round(device.dns.blockedDomains).toLocaleString('de-DE')}
                        </div>
                        <span className="lx-meta">Blocklist-Domains</span>
                      </div>
                    )}
                    {device.dns.cacheHitPct != null && (
                      <div>
                        <div className="lx-num text-[16px] text-[var(--txt)] font-medium">
                          {device.dns.cacheHitPct}%
                        </div>
                        <span className="lx-meta">Cache-Treffer</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="lx-meta">
                    Noch keine DNS/Adblock-Metriken am Router-Exporter — werden automatisch eingeblendet, sobald aktiv.
                  </p>
                )}
              </div>
            </>
          )}
        </>
      )}
    </article>
  );
}

export default function LabPage() {
  const site = useSiteConfig();
  const configuredHosts = site.lab?.hosts || [];
  const defaultGpuHost = configuredHosts.find((h) => h.type === 'gpu_server');
  const initialHost = defaultGpuHost?.id || configuredHosts[0]?.id || '';
  const initialMetric = defaultGpuHost ? 'gpu_temp' : 'cpu';

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Detail-Graph Auswahl
  const [chartHost, setChartHost] = useState(initialHost);
  const [chartMetric, setChartMetric] = useState(initialMetric);
  const [chartRange, setChartRange] = useState('1h');
  const [chartData, setChartData] = useState(null);
  const [chartLoading, setChartLoading] = useState(true);
  const [chartError, setChartError] = useState(null);

  const loadSnapshot = useCallback(async ({ manual = false } = {}) => {
    if (manual) setRefreshing(true);
    try {
      const res = await fetch(`/api/lab${manual ? '?refresh=1' : ''}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
      setData(json);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadChart = useCallback(async (host, metric, range) => {
    if (!host || !metric) {
      setChartLoading(false);
      return;
    }
    setChartLoading(true);
    setChartError(null);
    try {
      const params = new URLSearchParams({ host, metric, range });
      const res = await fetch(`/api/lab/range?${params.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
      setChartData(json);
    } catch (e) {
      setChartError(e.message);
    } finally {
      setChartLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
    const id = setInterval(() => loadSnapshot(), AUTO_REFRESH_MS);
    return () => clearInterval(id);
  }, [loadSnapshot]);

  useEffect(() => {
    loadChart(chartHost, chartMetric, chartRange);
  }, [chartHost, chartMetric, chartRange, loadChart]);

  useEffect(() => {
    if (chartRange !== '1h') return undefined;
    const id = setInterval(() => loadChart(chartHost, chartMetric, chartRange), 30000);
    return () => clearInterval(id);
  }, [chartHost, chartMetric, chartRange, loadChart]);

  const devices = data?.devices || [];
  const metricsByHost = useMemo(() => {
    const m = {};
    for (const d of devices) {
      m[d.id] = d.metrics || [];
    }
    return m;
  }, [devices]);

  const optionalHostIds = useMemo(
    () => new Set(devices.filter((d) => d.optional).map((d) => d.promHost || d.id)),
    [devices]
  );

  const handleSelectHost = (host) => {
    setChartHost(host);
    const available = metricsByHost[host] || [];
    if (!available.some((m) => m.key === chartMetric)) {
      setChartMetric(available[0]?.key || 'cpu');
    }
  };

  const handleSelectChart = (host, metric) => {
    setChartHost(host);
    setChartMetric(metric);
    const el = document.getElementById('lab-chart-panel');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (loading && !data) {
    return (
      <div>
        <SystemSubnav />
        <LoadingState title="Lab" label="Metriken werden aus Prometheus geladen …" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div>
        <SystemSubnav />
        <ErrorState error={`Prometheus nicht erreichbar (${error})`} onRetry={() => loadSnapshot({ manual: true })} />
      </div>
    );
  }

  const summary = data.summary || {};
  const targets = data.targets || [];
  const thresholds = data.thresholds || site.lab?.thresholds || { gpuTempWarn: 80, cpuTempWarn: 85, diskPctWarn: 90 };
  const hostMetrics = metricsByHost[chartHost] || [];
  const fetchedTime = data.fetchedAt
    ? new Date(data.fetchedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '–';

  const gpuWarn = summary.gpuMaxTemp != null && summary.gpuMaxTemp > thresholds.gpuTempWarn;
  const hostSummaryLabel = devices.map((d) => d.name).join(' · ');

  return (
    <div>
      <SystemSubnav />

      {/* Seitenkopf */}
      <header className="lx-head">
        <div>
          <h1>Lab</h1>
          <span className="lx-sub">
            {hostSummaryLabel ? `${hostSummaryLabel} · ` : ''}Stand{' '}
            <span className="lx-num">{fetchedTime}</span> · Auto-Refresh 15 s
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-track="lab-refresh"
            onClick={() => {
              loadSnapshot({ manual: true });
              loadChart(chartHost, chartMetric, chartRange);
            }}
            disabled={refreshing}
            className="lx-btn primary"
          >
            <RefreshCw size={15} strokeWidth={1.6} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{refreshing ? 'Lädt …' : 'Aktualisieren'}</span>
          </button>
        </div>
      </header>

      {/* Rahmenlose Kennzahlen-Reihe */}
      <section className="lx-stat-row mb-6" aria-label="Lab-Überblick">
        <div className="lx-stat-item">
          <div className="flex items-baseline gap-2">
            <span className={`lx-led ${summary.devicesUp >= 3 ? 'up' : summary.devicesUp > 0 ? 'warn' : 'down'}`} aria-hidden="true" />
            <span className={`lx-stat-val ${summary.devicesUp >= 3 ? 'text-[var(--up)]' : ''}`}>
              {summary.devicesUp}/{summary.devicesTotal}
            </span>
          </div>
          <span className="lx-meta">
            Geräte online{devices.some((d) => d.status === 'off') ? ' · PC aus' : ''}
          </span>
        </div>

        <div className="lx-stat-item">
          <div className={`lx-stat-val ${gpuWarn ? 'text-[var(--warn)]' : ''}`}>
            {summary.gpuMaxTemp != null ? `${summary.gpuMaxTemp} °C` : '–'}
          </div>
          <span className="lx-meta">
            GPU Spitze
            {summary.gpuTotalPowerW != null ? <> · <span className="lx-num">{summary.gpuTotalPowerW} W</span> gesamt</> : ''}
          </span>
        </div>

        <div className="lx-stat-item">
          <div className="lx-stat-val">
            {summary.hasWan && summary.wanTotalMbps != null
              ? `${summary.wanTotalMbps.toFixed(1).replace('.', ',')} Mbit/s`
              : '–'}
          </div>
          <span className="lx-meta">
            {summary.hasWan
              ? <>WAN ↓ <span className="lx-num">{summary.wanRxMbps}</span> · ↑ <span className="lx-num">{summary.wanTxMbps}</span> Mbit/s</>
              : 'WAN keine Daten'}
          </span>
        </div>

        <div className="lx-stat-item">
          <div className={`lx-stat-val ${summary.warningCount ? 'text-[var(--warn)]' : 'text-[var(--up)]'}`}>
            {summary.warningCount || 0}
          </div>
          <span className="lx-meta truncate" title={(summary.warnings || []).map((w) => w.text).join(' · ')}>
            {summary.warningCount
              ? (summary.warnings || []).slice(0, 2).map((w) => w.text).join(' · ')
              : 'Alle Schwellen OK'}
          </span>
        </div>
      </section>

      {/* Schwerpunkt-Panel: Verlaufs-Graph */}
      <section id="lab-chart-panel" className="lx-panel acc" aria-label="Verlaufs-Diagramm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <span className="lx-label acc">Verlauf</span>
            <h2 className="mt-1">{chartData?.label || 'Metrik-Verlauf'}</h2>
          </div>

          {/* Zeitraum 1h / 24h / 7d */}
          <div className="flex items-center gap-2" role="group" aria-label="Zeitraum">
            {RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                data-track="lab-range-select"
                onClick={() => setChartRange(r.key)}
                aria-pressed={chartRange === r.key}
                className={`lx-chip ${chartRange === r.key ? 'on' : ''}`}
              >
                <span className="lx-num">{r.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Host + Metrik Auswahl */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="flex flex-wrap gap-1.5 mr-3" role="group" aria-label="Gerät wählen">
            {devices.map((d) => (
              <button
                key={d.id}
                type="button"
                data-track="lab-device-chart"
                onClick={() => handleSelectHost(d.id)}
                aria-pressed={chartHost === d.id}
                className={`lx-chip ${chartHost === d.id ? 'on' : ''}`}
              >
                <span>{d.name}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Metrik wählen">
            {hostMetrics.map((m) => (
              <button
                key={m.key}
                type="button"
                data-track="lab-metric-select"
                onClick={() => setChartMetric(m.key)}
                aria-pressed={chartMetric === m.key}
                className={`lx-chip ${chartMetric === m.key ? 'on' : ''}`}
              >
                <span>{m.label}</span>
              </button>
            ))}
          </div>
        </div>

        <LabDetailChart
          data={chartData}
          loading={chartLoading}
          error={chartError}
          range={chartRange}
          warnThreshold={warnThresholdFor(chartMetric, thresholds)}
        />
      </section>

      {/* 01 Geräte */}
      <section className="lx-sec" aria-label="Geräte im Lab">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">01</span>
            <span>Geräte</span>
          </h2>
          <span className="lx-meta">
            Schwellen: GPU &gt; {thresholds.gpuTempWarn} °C · CPU &gt; {thresholds.cpuTempWarn} °C · Disk &gt; {thresholds.diskPctWarn}%
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {devices.map((d) => (
            <DeviceCard key={d.id} device={d} thresholds={thresholds} onSelectChart={handleSelectChart} />
          ))}
        </div>
      </section>

      {/* 02 Prometheus Targets */}
      <section className="lx-sec" aria-label="Prometheus-Targets">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">02</span>
            <span>Scrape-Targets</span>
          </h2>
          <span className="lx-meta lx-num">{data.prometheusUrl}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-[var(--line2)] text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--dim)]">
                <th className="py-2 pr-4 font-medium">Job</th>
                <th className="py-2 px-3 font-medium">Host</th>
                <th className="py-2 px-3 font-medium">Ziel</th>
                <th className="py-2 px-3 font-medium">Status</th>
                <th className="py-2 pl-3 font-medium text-right">Letzter Scrape</th>
              </tr>
            </thead>
            <tbody>
              {targets.map((t) => {
                const isOptOff = optionalHostIds.has(t.host) && t.health !== 'up';
                const led = t.health === 'up' ? 'up' : isOptOff ? '' : 'down';
                const tag = t.health === 'up' ? 'acc2' : isOptOff ? '' : 'down';
                const lbl = t.health === 'up' ? 'up' : isOptOff ? 'aus' : t.health;
                return (
                  <tr key={`${t.job}-${t.url}`} className="border-b border-[var(--line)] last:border-b-0">
                    <td className="py-2.5 pr-4 lx-num text-[var(--txt)] whitespace-nowrap">{t.job}</td>
                    <td className="py-2.5 px-3 text-[var(--txt2)] whitespace-nowrap">{t.host || '–'}</td>
                    <td className="py-2.5 px-3 lx-num text-[var(--dim)] whitespace-nowrap">{(t.url || '').replace(/^https?:\/\//, '').replace(/\/metrics$/, '')}</td>
                    <td className="py-2.5 px-3">
                      <span className={`lx-tag ${tag}`}>
                        <span className={`lx-led ${led}`} aria-hidden="true" />
                        <span>{lbl}</span>
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right lx-num text-[var(--dim)] whitespace-nowrap">
                      {t.lastScrape
                        ? new Date(t.lastScrape).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                        : '–'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
