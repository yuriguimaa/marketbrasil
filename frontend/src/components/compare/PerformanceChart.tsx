import { useEffect, useRef, useState } from 'react';
import { createChart, LineStyle, type IChartApi, type ISeriesApi, type Time } from 'lightweight-charts';
import { chartTheme } from '../PriceChart';
import { pct } from '../../lib/format';
import type { Point } from '../../lib/compareMetrics';
import type { ComputedItem } from './model';

/** Último valor da curva em `t` ou antes dele (curvas mensais, como o IPCA, ficam em degraus). */
function valueAt(pts: Point[], t: number): number | undefined {
  let lo = 0, hi = pts.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (pts[m].t <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans < 0 ? undefined : pts[ans].v;
}

const dateLabel = (t: number) => new Date(t * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

interface Tip { x: number; y: number; t: number }

/**
 * Rentabilidade acumulada de todos os itens no mesmo eixo, com tooltip único
 * (data e valor de cada linha naquele dia, do maior para o menor).
 */
export function PerformanceChart({ items, hidden, height = 380 }: { items: ComputedItem[]; hidden: Set<string>; height?: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const series = useRef(new Map<string, ISeriesApi<'Line'>>());
  const chartRef = useRef<IChartApi | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [tipW, setTipW] = useState(180);
  const tipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const chart = createChart(el, {
      ...chartTheme(height), width: el.clientWidth,
      localization: { locale: 'pt-BR', priceFormatter: (p: number) => (p > 0 ? '+' : '') + p.toFixed(1).replace('.', ',') + '%' },
      timeScale: { borderColor: '#222a37', rightOffset: 2, fixLeftEdge: true, fixRightEdge: true },
      crosshair: { ...chartTheme(height).crosshair, horzLine: { visible: false, labelVisible: false } },
      handleScroll: false, handleScale: false,
    });
    chartRef.current = chart;
    const map = new Map<string, ISeriesApi<'Line'>>();
    items.forEach((it, i) => {
      const s = chart.addLineSeries({
        color: it.color, lineWidth: it.benchmark ? 1 : 2, lineStyle: it.benchmark ? LineStyle.Dashed : LineStyle.Solid,
        priceLineVisible: false, lastValueVisible: true, crosshairMarkerRadius: 3.5, visible: !hidden.has(it.symbol),
      });
      s.setData(it.cumulative.map((p) => ({ time: p.t as Time, value: p.v })));
      if (i === 0) s.createPriceLine({ price: 0, color: '#4a5468', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
      map.set(it.symbol, s);
    });
    series.current = map;
    chart.timeScale().fitContent();
    chart.subscribeCrosshairMove((p) => {
      if (!p.point || p.time == null || p.point.x < 0) { setTip(null); return; }
      setTip({ x: p.point.x, y: p.point.y, t: Number(p.time) });
    });
    const ro = new ResizeObserver(() => { chart.applyOptions({ width: el.clientWidth }); chart.timeScale().fitContent(); });
    ro.observe(el);
    return () => { ro.disconnect(); chart.remove(); chartRef.current = null; series.current = new Map(); };
    // `hidden` é aplicado no efeito abaixo, sem recriar o gráfico
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, height]);

  useEffect(() => {
    series.current.forEach((s, sym) => s.applyOptions({ visible: !hidden.has(sym) }));
  }, [hidden, items]);

  useEffect(() => { if (tipRef.current) setTipW(tipRef.current.offsetWidth); }, [tip]);

  const rows = tip
    ? items.filter((it) => !hidden.has(it.symbol))
      .map((it) => ({ it, v: valueAt(it.cumulative, tip.t) }))
      .filter((r) => r.v != null)
      .sort((a, b) => b.v! - a.v!)
    : [];
  const w = wrap.current?.clientWidth ?? 0;
  const left = tip ? (tip.x + 16 + tipW > w - 60 ? tip.x - tipW - 16 : tip.x + 16) : 0;

  return (
    <div ref={wrap} className="cmp-chart" onMouseLeave={() => setTip(null)}>
      <div ref={box} style={{ height }} role="img" aria-label={'Rentabilidade acumulada: ' + items.map((it) => `${it.symbol} ${pct(it.metrics.total)}`).join(', ')} />
      {tip && rows.length > 0 && (
        <div ref={tipRef} className="cmp-tip" style={{ left: Math.max(4, left), top: 8 }}>
          <div className="cmp-tip-date">{dateLabel(tip.t)}</div>
          {rows.map(({ it, v }) => (
            <div key={it.symbol} className="cmp-tip-row">
              <i className={it.benchmark ? 'cmp-dash' : 'cmp-dot'} style={it.benchmark ? { color: it.color } : { background: it.color }} />
              <span>{it.symbol}</span>
              <b className={'num ' + (v! > 0 ? 'up' : v! < 0 ? 'down' : 'flat')}>{pct(v)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Legenda clicável: cada item liga/desliga a linha no gráfico. */
export function ChartLegend({ items, hidden, onToggle }: { items: ComputedItem[]; hidden: Set<string>; onToggle: (s: string) => void }) {
  return (
    <div className="cmp-legend" role="group" aria-label="Linhas do gráfico">
      {items.map((it) => {
        const off = hidden.has(it.symbol);
        return (
          <button key={it.symbol} type="button" className={'cmp-leg' + (off ? ' off' : '')} aria-pressed={!off} onClick={() => onToggle(it.symbol)}
            title={(off ? 'Mostrar ' : 'Ocultar ') + it.symbol}>
            <i className={it.benchmark ? 'cmp-dash' : 'cmp-line'} style={{ color: it.color }} />
            <span>{it.symbol}</span>
            <span className={'num ' + ((it.metrics.total ?? 0) >= 0 ? 'up' : 'down')}>{it.state === 'ready' ? pct(it.metrics.total) : '—'}</span>
          </button>
        );
      })}
    </div>
  );
}
