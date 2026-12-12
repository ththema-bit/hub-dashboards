'use client';
import { useEffect, useState } from 'react';
import { ArrowUp, ArrowDown, Minus, RefreshCw, TrendingUp } from 'lucide-react';
import { LoadingState, EmptyState, ErrorState } from '@/components/States';
import { SearchBar } from '@/components/SearchBar';
import { SignalBarChart, TrendChart, VolumeChart } from '@/components/AionCharts';

const signalTag = { buy: 'acc2', sell: 'down', hold: 'warn', none: '' };
const signalLabels = { buy: 'Kaufen', sell: 'Verkaufen', hold: 'Halten', none: '–' };
const trendIcons = { up: ArrowUp, down: ArrowDown, stable: Minus };
const trendColors = { up: 'text-[var(--up)]', down: 'text-[var(--down)]', stable: 'text-[var(--dim)]' };

export default function AionPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [showCharts, setShowCharts] = useState(false);
  const [summary, setSummary] = useState(null);

  const loadItems = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filter !== 'all') params.set('signal', filter);
      if (query) params.set('q', query);
      const url = `/api/aion-market${params.toString() ? '?' + params.toString() : ''}`;
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json();
      const list = Array.isArray(data) ? data : [];
      setItems(list);
      setSummary({
        buy_signals: list.filter(i => i.signal === 'buy').length,
        sell_signals: list.filter(i => i.signal === 'sell').length,
        hold_signals: list.filter(i => i.signal === 'hold').length,
        none_signals: list.filter(i => i.signal === 'none' || !i.signal).length,
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadItems(); }, [filter]);

  const syncMarket = async () => {
    setSyncing(true);
    try {
      await fetch('/api/aion-market/sync', { method: 'POST' });
      loadItems();
    } catch (e) {
      setError(e.message);
    } finally {
      setSyncing(false);
    }
  };

  if (loading) return <LoadingState title="Aion 2 Market" label="Marktdaten werden geladen …" />;
  if (error) return <ErrorState error={error} onRetry={loadItems} />;

  return (
    <div>
      <header className="lx-head">
        <div>
          <h1>Aion 2 Market</h1>
          <span className="lx-sub">Marktpreise und Signale</span>
        </div>
        <div className="flex gap-2">
          <button type="button" data-track="aion-toggle-charts" onClick={() => setShowCharts(!showCharts)} aria-pressed={showCharts} className={`lx-chip ${showCharts ? 'on' : ''}`}>
            <TrendingUp size={15} strokeWidth={1.6} aria-hidden="true" />
            <span>Charts</span>
          </button>
          <button type="button" data-track="aion-sync" onClick={syncMarket} disabled={syncing} className="lx-btn primary">
            <RefreshCw size={15} strokeWidth={1.6} className={syncing ? 'animate-spin' : ''} aria-hidden="true" />
            <span>Sync</span>
          </button>
        </div>
      </header>

      {summary && (
        <div className="lx-stat-row mb-6">
          <div className="lx-stat-item">
            <div className="lx-stat-val text-[var(--up)]">{summary.buy_signals}</div>
            <span className="lx-meta">Kaufen</span>
          </div>
          <div className="lx-stat-item">
            <div className="lx-stat-val text-[var(--down)]">{summary.sell_signals}</div>
            <span className="lx-meta">Verkaufen</span>
          </div>
          <div className="lx-stat-item">
            <div className="lx-stat-val text-[var(--warn)]">{summary.hold_signals}</div>
            <span className="lx-meta">Halten</span>
          </div>
          <div className="lx-stat-item">
            <div className="lx-stat-val text-[var(--dim)]">{summary.none_signals}</div>
            <span className="lx-meta">Neutral</span>
          </div>
        </div>
      )}

      {showCharts && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <SignalBarChart data={summary} />
          <TrendChart items={items} />
          <VolumeChart items={items} />
        </div>
      )}

      <div className="mb-4">
        <SearchBar value={query} onChange={setQuery} placeholder="Item suchen …" onSearch={() => loadItems()} />
      </div>

      <div className="flex gap-2 mb-6 overflow-x-auto" role="group" aria-label="Signal filtern">
        {['all', 'buy', 'sell', 'hold'].map(f => (
          <button key={f} type="button" data-track="aion-filter-signal" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`lx-chip ${filter === f ? 'on' : ''}`}>
            {f === 'all' ? 'Alle' : signalLabels[f]}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <EmptyState
          title={query ? 'Keine Ergebnisse' : 'Keine Items'}
          description={query ? `Nichts für „${query}“ gefunden.` : 'Starte einen Sync, um Marktdaten zu laden.'}
          actionLabel="Sync starten"
          onAction={syncMarket}
        />
      ) : (
        <ul className="lx-list">
          {items.map(item => {
            const TrendIcon = trendIcons[item.trend] || Minus;
            return (
              <li key={item.id} className="py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-[15px] text-[var(--txt)] truncate">{item.item_name}</span>
                    <span className={`lx-tag ${signalTag[item.signal] || ''}`}>{signalLabels[item.signal] || '–'}</span>
                  </div>
                  <TrendIcon size={16} strokeWidth={1.6} className={trendColors[item.trend]} aria-hidden="true" />
                </div>
                <div className="flex gap-5 mt-1.5 text-[13px] flex-wrap lx-num">
                  <span><span className="text-[var(--dim)]">Kauf </span><span className="text-[var(--up)]">{item.buy_price?.toFixed(2) || '–'}</span></span>
                  <span><span className="text-[var(--dim)]">Verkauf </span><span className="text-[var(--down)]">{item.sell_price?.toFixed(2) || '–'}</span></span>
                  <span><span className="text-[var(--dim)]">Vol </span><span>{item.volume || 0}</span></span>
                  {item.signal_strength > 0 && (
                    <span><span className="text-[var(--dim)]">Stärke </span><span className="text-[var(--acc)]">{item.signal_strength}</span></span>
                  )}
                </div>
                {item.last_updated && (
                  <div className="lx-meta mt-1">Stand: <span className="lx-num">{new Date(item.last_updated).toLocaleString('de-DE')}</span></div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
