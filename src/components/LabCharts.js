'use client';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';

const COLOR_HEX = {
  acc2: '#3ccbb5',
  acc: '#b496ea',
  warn: '#e3a65f',
  down: '#ef6f5f',
  txt2: '#bfbaca',
};

const TOOLTIP_STYLE = {
  background: '#211e28',
  border: '1px solid #3a3643',
  borderRadius: 0,
  fontSize: 12,
  fontFamily: 'Geist Mono, monospace',
  color: '#efedf3',
  padding: '8px 10px',
};

function formatAxisTime(ts, range) {
  const d = new Date(ts * 1000);
  if (range === '7d') {
    return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' +
      d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function formatTooltipTime(ts) {
  const d = new Date(ts * 1000);
  return d.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

// Kompakte Inline-Sparkline (1h Verlauf) im Lyx-2-Look
export function LabSparkline({ data, color = 'acc2', unit = '', label = 'Verlauf', onClick }) {
  const hasData = Array.isArray(data) && data.length >= 2;
  const stroke = COLOR_HEX[color] || COLOR_HEX.acc2;

  const inner = (
    <div className="w-[104px] h-[28px] shrink-0" aria-hidden="true">
      {hasData ? (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
            <Line
              type="monotone"
              dataKey="v"
              stroke={stroke}
              strokeWidth={1.5}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <span className="block w-full h-[1px] bg-[var(--line2)]" />
        </div>
      )}
    </div>
  );

  if (!onClick) return inner;

  const last = hasData ? data[data.length - 1]?.v : null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 px-2 py-1 bg-[var(--raise)] hover:bg-[var(--raise-h)] transition-colors cursor-pointer min-h-[36px]"
      title={`${label} im Detail-Verlauf öffnen`}
      aria-label={`${label}${last != null ? `: aktuell ${last}${unit ? ' ' + unit : ''}` : ''} – Detail-Verlauf anzeigen`}
    >
      {inner}
    </button>
  );
}

// Großer Detail-Verlaufsgraph (1h / 6h / 24h / 7d) im Lyx-2-Stil
export function LabDetailChart({ data, loading, error, range, warnThreshold, critThreshold, height = 240 }) {
  if (error) {
    return (
      <div className="py-10 text-center text-[14px] text-[var(--down)]">
        Verlauf konnte nicht geladen werden: {error}
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="py-10 text-center text-[14px] text-[var(--dim)]">
        Verlaufsdaten werden aus Prometheus geladen …
      </div>
    );
  }

  const points = data?.points || [];
  const series = data?.series || [];
  const unit = data?.unit || '';

  if (!points.length || !series.length) {
    return (
      <div className="py-10 text-center text-[14px] text-[var(--dim)]">
        Für diese Auswahl liegen im gewählten Zeitraum noch keine Messpunkte vor.
      </div>
    );
  }

  const isPercent = unit === '%';
  const yDomain = isPercent ? [0, 100] : ['auto', 'auto'];

  return (
    <div>
      {/* Legende */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-3 text-[13px]">
        {series.map((s) => {
          const hex = COLOR_HEX[s.color] || COLOR_HEX.acc2;
          const latest = [...points].reverse().find((p) => p[s.key] != null)?.[s.key];
          return (
            <span key={s.key} className="inline-flex items-center gap-2 text-[var(--txt2)]">
              <span className="inline-block w-2.5 h-2.5 shrink-0" style={{ background: hex }} aria-hidden="true" />
              <span>{s.name}</span>
              {latest != null && (
                <span className="lx-num text-[var(--txt)] font-medium">
                  {latest}{unit ? ` ${unit}` : ''}
                </span>
              )}
            </span>
          );
        })}
        {warnThreshold != null && (
          <span className="inline-flex items-center gap-1.5 text-[var(--warn)] text-[12px] ml-auto">
            <span className="inline-block w-3 h-[1px] border-t border-dashed border-[var(--warn)]" aria-hidden="true" />
            <span className="lx-num">Warn {warnThreshold} {unit}</span>
          </span>
        )}
        {critThreshold != null && (
          <span className={`inline-flex items-center gap-1.5 text-[var(--down)] text-[12px] ${warnThreshold == null ? 'ml-auto' : ''}`}>
            <span className="inline-block w-3 h-[1px] border-t border-dashed border-[var(--down)]" aria-hidden="true" />
            <span className="lx-num">Krit {critThreshold} {unit}</span>
          </span>
        )}
      </div>

      {/* Chart */}
      <div className="w-full" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 8, bottom: 4, left: 0 }}>
            <XAxis
              dataKey="ts"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(ts) => formatAxisTime(ts, range)}
              axisLine={{ stroke: '#3a3643' }}
              tickLine={false}
              minTickGap={42}
              tick={{ fill: '#9e99aa', fontSize: 10, fontFamily: 'Geist Mono, monospace' }}
            />
            <YAxis
              domain={yDomain}
              width={48}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => `${Math.round(v * 10) / 10}${unit === '%' ? '%' : ''}`}
              tick={{ fill: '#9e99aa', fontSize: 10, fontFamily: 'Geist Mono, monospace' }}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              labelFormatter={formatTooltipTime}
              formatter={(value, name) => {
                const s = series.find((x) => x.key === name);
                return [`${value}${unit ? ` ${unit}` : ''}`, s?.name || name];
              }}
            />
            {warnThreshold != null && (
              <ReferenceLine
                y={warnThreshold}
                stroke="#e3a65f"
                strokeDasharray="4 4"
                strokeWidth={1}
              />
            )}
            {critThreshold != null && (
              <ReferenceLine
                y={critThreshold}
                stroke="#ef6f5f"
                strokeDasharray="4 4"
                strokeWidth={1}
              />
            )}
            {series.map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.key}
                stroke={COLOR_HEX[s.color] || COLOR_HEX.acc2}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 3, strokeWidth: 0, fill: COLOR_HEX[s.color] || COLOR_HEX.acc2 }}
                isAnimationActive={false}
                connectNulls
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
