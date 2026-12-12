'use client';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const TOOLTIP_STYLE = {
  background: '#211e28',
  border: 'none',
  borderRadius: 0,
  fontSize: 12,
  fontFamily: 'Geist Mono, monospace',
  color: '#efedf3',
};

export function SignalBarChart({ data }) {
  const chartData = [
    { name: 'Kauf', value: data?.buy_signals || 0, fill: '#3ccbb5' },
    { name: 'Verkauf', value: data?.sell_signals || 0, fill: '#ef6f5f' },
    { name: 'Halten', value: data?.hold_signals || 0, fill: '#e3a65f' },
    { name: 'Neutral', value: data?.none_signals || 0, fill: '#7d7789' },
  ];

  return (
    <div className="lx-block">
      <h3 className="mb-3">Signal-Verteilung</h3>
      <div className="w-full" style={{ height: 180 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} barSize={28}>
            <XAxis dataKey="name" axisLine={{ stroke: '#3a3643' }} tickLine={false} tick={{ fill: '#9e99aa', fontSize: 10, fontFamily: 'Geist Mono, monospace' }} />
            <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9e99aa', fontSize: 10, fontFamily: 'Geist Mono, monospace' }} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Bar dataKey="value" radius={0}>
              {chartData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function TrendChart({ items }) {
  if (!items || items.length === 0) return null;

  const trendData = [
    { name: 'Steigend', value: items.filter(i => i.trend === 'up').length, fill: '#3ccbb5' },
    { name: 'Fallend', value: items.filter(i => i.trend === 'down').length, fill: '#ef6f5f' },
    { name: 'Stabil', value: items.filter(i => i.trend === 'stable').length, fill: '#7d7789' },
  ];

  return (
    <div className="lx-block">
      <h3 className="mb-3">Trend-Verteilung</h3>
      <div className="w-full" style={{ height: 180 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={trendData} barSize={28}>
            <XAxis dataKey="name" axisLine={{ stroke: '#3a3643' }} tickLine={false} tick={{ fill: '#9e99aa', fontSize: 10, fontFamily: 'Geist Mono, monospace' }} />
            <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9e99aa', fontSize: 10, fontFamily: 'Geist Mono, monospace' }} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Bar dataKey="value" radius={0}>
              {trendData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function VolumeChart({ items }) {
  if (!items || items.length === 0) return null;

  const topItems = [...items]
    .sort((a, b) => (b.volume || 0) - (a.volume || 0))
    .slice(0, 8)
    .map(i => ({ name: i.item_name.length > 12 ? i.item_name.slice(0, 12) + '…' : i.item_name, value: i.volume || 0 }));

  return (
    <div className="lx-block">
      <h3 className="mb-3">Top-Items nach Volumen</h3>
      <div className="w-full" style={{ height: 200 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={topItems} layout="vertical" barSize={14}>
            <XAxis type="number" axisLine={{ stroke: '#3a3643' }} tickLine={false} tick={{ fill: '#9e99aa', fontSize: 10, fontFamily: 'Geist Mono, monospace' }} />
            <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#bfbaca', fontSize: 10, fontFamily: 'Geist Mono, monospace' }} width={84} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Bar dataKey="value" fill="#b496ea" radius={0} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
