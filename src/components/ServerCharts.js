'use client';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

const TOOLTIP_STYLE = {
  background: '#211e28',
  border: 'none',
  borderRadius: 0,
  fontSize: 12,
  fontFamily: 'Geist Mono, monospace',
  color: '#efedf3',
};

// Lyx 2 Säulendiagramm: kantig (radius 0), Grundlinie n6, keine Gitterlinien, Achsen Mono 10 dim
export function GpuChart({ gpus }) {
  if (!gpus || !Array.isArray(gpus) || gpus.length === 0) return null;

  const data = gpus.map(g => ({
    name: g.name?.split(' ').slice(-1)[0] || `GPU ${g.index || '?'}`,
    temp: g.temp || 0,
    vram: Math.round((g.memUsed / (g.memTotal || 1)) * 100),
    util: g.util || 0,
  }));

  return (
    <div className="lx-block">
      <h3 className="mb-3">GPU-Auslastung</h3>
      <div className="w-full" style={{ height: 200 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barSize={18}>
            <XAxis dataKey="name" axisLine={{ stroke: '#3a3643' }} tickLine={false} tick={{ fill: '#9e99aa', fontSize: 10, fontFamily: 'Geist Mono, monospace' }} />
            <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9e99aa', fontSize: 10, fontFamily: 'Geist Mono, monospace' }} domain={[0, 100]} />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value, name) => [`${value}${name === 'temp' ? '°C' : '%'}`, name === 'temp' ? 'Temperatur' : name === 'vram' ? 'VRAM' : 'Last']}
            />
            <Bar dataKey="temp" fill="#e3a65f" name="temp" radius={0} />
            <Bar dataKey="vram" fill="#b496ea" name="vram" radius={0} />
            <Bar dataKey="util" fill="#3ccbb5" name="util" radius={0} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

const STATUS_TAG = { online: 'acc2', offline: 'down', degraded: 'warn', unknown: '' };
const STATUS_LED = { online: 'up', offline: 'down', degraded: 'warn', unknown: '' };

export function ServiceOverviewChart({ services }) {
  if (!services || services.length === 0) return null;

  return (
    <div className="lx-block">
      <h3 className="mb-3">Dienst-Übersicht</h3>
      <ul className="lx-list">
        {services.map(s => {
          const st = s.status || 'unknown';
          return (
            <li key={s.service_name || s.service} className="flex items-center justify-between py-2 gap-3">
              <span className="flex items-center gap-2 text-[14px] text-[var(--txt)]">
                <span className={`lx-led ${STATUS_LED[st] || ''}`} aria-hidden="true" />
                <span>{s.label || s.service_name || s.service || '?'}</span>
              </span>
              <span className={`lx-tag ${STATUS_TAG[st] || ''}`}>{st}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
