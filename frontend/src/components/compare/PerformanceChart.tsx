import { useEffect, useMemo, useRef, useState } from 'react';
import { createChart, LineStyle, MismatchDirection, type IChartApi, type ISeriesApi, type Logical, type Time } from 'lightweight-charts';
import { chartTheme } from '../PriceChart';
import { pct } from '../../lib/format';
import { attachPan } from '../../lib/pan';
import { attachMeasure, returnBetween, type Span } from '../../lib/measure';
import type { Point } from '../../lib/compareMetrics';
import { itemLabel, type ComputedItem } from './model';

/** Último valor da curva em `t` ou antes dele (curvas mensais, como o IPCA, ficam em degraus). */
function valueAt(pts: Point[], t: number): number | undefined {
  let lo = 0, hi = pts.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (pts[m].t <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans < 0 ? undefined : pts[ans].v;
}

const dateLabel = (t: number) => new Date(t * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

interface Tip { x: number; y: number; t: number }
interface Range { from: number; to: number }
/** Período marcado: posição na tela, datas e rendimento de cada linha no trecho. */
interface Measure { x1: number; x2: number; w: number; h: number; from: number; to: number; ret: Record<string, number | undefined> }

/**
 * Recalcula a rentabilidade a partir de `from`: com zoom, cada linha mostra quanto rendeu desde o
 * início do trecho visível (senão a comparação do trecho fica distorcida pelo que veio antes).
 */
export function rebase(pts: Point[], from: number): Point[] {
  const base = valueAt(pts, from) ?? pts[0]?.v;
  if (base == null) return pts;
  const k = 1 + base / 100;
  return pts.map((p) => ({ t: p.t, v: ((1 + p.v / 100) / k - 1) * 100 }));
}

const ZOOM_STEP = 0.6;

/**
 * Rentabilidade acumulada de todos os itens no mesmo eixo, com tooltip único
 * (data e valor de cada linha naquele dia, do maior para o menor).
 */
export function PerformanceChart({ items, hidden, height = 380, onZoomValues }: {
  items: ComputedItem[]; hidden: Set<string>; height?: number;
  /** Rentabilidade de cada linha no trecho visível (null sem zoom), para a legenda acompanhar o gráfico. */
  onZoomValues?: (v: Record<string, number | undefined> | null) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const series = useRef(new Map<string, ISeriesApi<'Line'>>());
  const chartRef = useRef<IChartApi | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [tipW, setTipW] = useState(180);
  const tipRef = useRef<HTMLDivElement>(null);
  /** Trecho visível quando há zoom; null = período inteiro. */
  const [range, setRange] = useState<Range | null>(null);
  const spanRef = useRef<Span | null>(null);
  const placeMeasure = useRef<() => void>(() => {});
  const [measure, setMeasure] = useState<Measure | null>(null);
  const zoomed = useRef(false);
  zoomed.current = range != null;

  // curvas exibidas: originais ou recalculadas a partir do início do zoom
  const shown = useMemo(() => (range ? items.map((it) => ({ ...it, cumulative: rebase(it.cumulative, range.from) })) : items), [items, range]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setRange(null);
    spanRef.current = null;
    setMeasure(null);
    const chart = createChart(el, {
      ...chartTheme(height), width: el.clientWidth,
      localization: { locale: 'pt-BR', priceFormatter: (p: number) => (p > 0 ? '+' : '') + p.toFixed(1).replace('.', ',') + '%' },
      timeScale: { borderColor: '#222a37', rightOffset: 2, fixLeftEdge: true, fixRightEdge: true },
      crosshair: { ...chartTheme(height).crosshair, horzLine: { visible: false, labelVisible: false } },
      // arrastar mede um período e Shift + arrastar move (veja attachMeasure); roda do mouse e pinça (toque e touchpad) dão zoom (a roda é tratada em onWheel)
      handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: false, axisDoubleClickReset: false },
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

    // datas de todas as linhas juntas: a posição no eixo é o índice nesta lista
    const times = [...new Set(items.flatMap((it) => it.cumulative.map((p) => p.t)))].sort((a, b) => a - b);
    const place = () => {
      const sp = spanRef.current;
      const ts = chart.timeScale();
      const x1 = sp && ts.logicalToCoordinate(sp.from as Logical), x2 = sp && ts.logicalToCoordinate(sp.to as Logical);
      if (!sp || x1 == null || x2 == null) { setMeasure(null); return; }
      const ret: Measure['ret'] = {};
      map.forEach((s, sym) => {
        const at = (i: number) => (s.dataByIndex(i, MismatchDirection.NearestLeft) as { value?: number } | null)?.value;
        const a = at(sp.from), b = at(sp.to);
        ret[sym] = a == null || b == null ? undefined : returnBetween(a, b);
      });
      setMeasure({ x1, x2, w: ts.width(), h: height - ts.height(), from: times[sp.from], to: times[sp.to], ret });
    };
    placeMeasure.current = place;
    const detachMeasure = attachMeasure(el, chart, () => times.length - 1, (sp) => { spanRef.current = sp; place(); });
    // só no tempo: a escala de rentabilidade se refaz a cada trecho visível
    const detachPan = attachPan([el], chart);
    const follow = () => { if (spanRef.current) place(); };
    chart.timeScale().subscribeVisibleLogicalRangeChange(follow);
    chart.timeScale().subscribeSizeChange(follow);

    // o trecho visível vira estado depois que o movimento assenta (recalcular a cada quadro pesaria)
    let timer: ReturnType<typeof setTimeout> | undefined;
    const first = Math.min(...items.flatMap((it) => it.cumulative.slice(0, 1).map((p) => p.t)));
    const last = Math.max(...items.flatMap((it) => it.cumulative.slice(-1).map((p) => p.t)));
    chart.timeScale().subscribeVisibleTimeRangeChange((r) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!r) return;
        const from = Number(r.from), to = Number(r.to);
        const full = from <= first + 86400 && to >= last - 86400;
        setRange((prev) => (full ? null : prev && prev.from === from && prev.to === to ? prev : { from, to }));
      }, 160);
    });

    // Roda do mouse dá zoom em volta do cursor; rolagem horizontal (touchpad) move no tempo.
    // Com o gráfico já mostrando o período inteiro, girar para afastar rola a página normalmente,
    // para o gráfico não prender quem só quer descer a página.
    const lastIndex = Math.max(0, ...items.map((it) => it.cumulative.length - 1));
    const onWheel = (e: WheelEvent) => {
      const ts = chart.timeScale();
      const r = ts.getVisibleLogicalRange();
      if (!r) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        const shift = (e.deltaX / el.clientWidth) * (r.to - r.from);
        ts.setVisibleLogicalRange({ from: r.from + shift, to: r.to + shift });
        return;
      }
      const full = r.from <= 0.5 && r.to >= lastIndex - 0.5;
      if (e.deltaY > 0 && full) return; // deixa a página rolar
      e.preventDefault(); // senão a página rola (ou, com Ctrl, o navegador dá zoom na página inteira)
      // linha (Firefox) e página valem mais que pixel; a pinça do touchpad chega com Ctrl e deltas pequenos
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * el.clientHeight : e.deltaY;
      zoomAt(chart, Math.exp(Math.max(-1, Math.min(1, dy * (e.ctrlKey ? 0.01 : 0.0025)))), e.clientX - el.getBoundingClientRect().left);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    // sem zoom, o gráfico acompanha a largura mostrando o período inteiro; com zoom, mantém o trecho escolhido
    const ro = new ResizeObserver(() => {
      chart.applyOptions({ width: el.clientWidth });
      if (!zoomed.current) chart.timeScale().fitContent();
    });
    ro.observe(el);
    return () => {
      clearTimeout(timer); ro.disconnect(); detachMeasure(); detachPan(); placeMeasure.current = () => {};
      el.removeEventListener('wheel', onWheel);
      chart.remove(); chartRef.current = null; series.current = new Map();
    };
    // `hidden` e o recálculo do zoom são aplicados nos efeitos abaixo, sem recriar o gráfico
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, height]);

  // troca os dados pelos recalculados mantendo exatamente o trecho visível
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const ts = chart.timeScale();
    const logical = ts.getVisibleLogicalRange();
    shown.forEach((it) => series.current.get(it.symbol)?.setData(it.cumulative.map((p) => ({ time: p.t as Time, value: p.v }))));
    if (logical) ts.setVisibleLogicalRange(logical);
    if (spanRef.current) placeMeasure.current();
  }, [shown]);

  useEffect(() => {
    if (!onZoomValues) return;
    onZoomValues(range ? Object.fromEntries(shown.map((it) => [it.symbol, valueAt(it.cumulative, range.to)])) : null);
  }, [shown, range, onZoomValues]);

  useEffect(() => {
    series.current.forEach((s, sym) => s.applyOptions({ visible: !hidden.has(sym) }));
  }, [hidden, items]);

  useEffect(() => { if (tipRef.current) setTipW(tipRef.current.offsetWidth); }, [tip, measure]);

  // com um período marcado, o quadro mostra o rendimento de cada linha dentro dele
  const rows = tip || measure
    ? shown.filter((it) => !hidden.has(it.symbol))
      .map((it) => ({ it, v: measure ? measure.ret[it.symbol] : valueAt(it.cumulative, tip!.t) }))
      .filter((r) => r.v != null)
      .sort((a, b) => b.v! - a.v!)
    : [];
  const w = wrap.current?.clientWidth ?? 0;
  const left = measure
    ? Math.min(Math.max(4, (Math.max(0, measure.x1) + Math.min(measure.w, measure.x2)) / 2 - tipW / 2), measure.w - tipW)
    : tip ? (tip.x + 16 + tipW > w - 60 ? tip.x - tipW - 16 : tip.x + 16) : 0;

  return (
    <div ref={wrap} className="cmp-chart" onMouseLeave={() => setTip(null)}>
      <div className="cmp-zoom">
        <span className="cmp-zoom-info">
          {range
            ? <>Rentabilidade desde <b>{dateLabel(range.from)}</b> até {dateLabel(range.to)}</>
            : <span className="dim">Arraste para medir um período · Ctrl + botão direito move · roda do mouse dá zoom · duplo clique volta</span>}
        </span>
        <div className="cmp-zoom-btns" role="group" aria-label="Zoom do gráfico">
          <button type="button" className="icon-btn" aria-label="Aproximar" title="Aproximar" onClick={() => chartRef.current && zoomAt(chartRef.current, ZOOM_STEP)}>+</button>
          <button type="button" className="icon-btn" aria-label="Afastar" title="Afastar" disabled={!range} onClick={() => chartRef.current && zoomAt(chartRef.current, 1 / ZOOM_STEP)}>−</button>
          <button type="button" className="btn sm" disabled={!range} onClick={() => chartRef.current?.timeScale().fitContent()}>Ver tudo</button>
        </div>
      </div>
      <div style={{ position: 'relative' }}>
        <div ref={box} className="measurable" style={{ height, touchAction: 'pan-y' }} role="img" aria-label={'Rentabilidade acumulada: ' + items.map((it) => `${itemLabel(it, 80)} ${pct(it.metrics.total)}`).join(', ')} />
        {measure && (
          <div className="measure flat" style={{ width: measure.w, height: measure.h }}>
            <div className="measure-band" style={{ left: measure.x1, width: measure.x2 - measure.x1 }} />
          </div>
        )}
      </div>
      {(tip || measure) && rows.length > 0 && (
        <div ref={tipRef} className="cmp-tip" style={{ left: Math.max(4, left), top: 8 }}>
          <div className="cmp-tip-date">{measure ? `${dateLabel(measure.from)} – ${dateLabel(measure.to)}` : dateLabel(tip!.t)}</div>
          {rows.map(({ it, v }) => (
            <div key={it.symbol} className="cmp-tip-row">
              <i className={it.benchmark ? 'cmp-dash' : 'cmp-dot'} style={it.benchmark ? { color: it.color } : { background: it.color }} />
              <span>{itemLabel(it)}</span>
              <b className={'num ' + (v! > 0 ? 'up' : v! < 0 ? 'down' : 'flat')}>{pct(v)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Aproxima (`factor` < 1) ou afasta (> 1) o eixo do tempo em volta da coordenada `x` (padrão: centro).
 * Limita a pelo menos 5 pontos visíveis; afastar além do período inteiro volta ao período inteiro.
 */
function zoomAt(chart: IChartApi, factor: number, x?: number) {
  const ts = chart.timeScale();
  const r = ts.getVisibleLogicalRange();
  if (!r) return;
  ts.applyOptions({ fixLeftEdge: true, fixRightEdge: true }); // mover o gráfico solta as bordas
  const width = r.to - r.from;
  const pivot = x != null ? ts.coordinateToLogical(x) ?? (r.from + r.to) / 2 : (r.from + r.to) / 2;
  const next = Math.max(5, width * factor);
  const ratio = (pivot - r.from) / width;
  ts.setVisibleLogicalRange({ from: pivot - next * ratio, to: pivot + next * (1 - ratio) });
}

/** Legenda clicável: cada item liga/desliga a linha no gráfico. */
export function ChartLegend({ items, hidden, onToggle, values }: {
  items: ComputedItem[]; hidden: Set<string>; onToggle: (s: string) => void;
  /** Com zoom: rentabilidade no trecho visível no lugar da do período inteiro. */
  values?: Record<string, number | undefined> | null;
}) {
  return (
    <div className="cmp-legend" role="group" aria-label="Linhas do gráfico">
      {items.map((it) => {
        const off = hidden.has(it.symbol);
        return (
          <button key={it.symbol} type="button" className={'cmp-leg' + (off ? ' off' : '')} aria-pressed={!off} onClick={() => onToggle(it.symbol)}
            title={(off ? 'Mostrar ' : 'Ocultar ') + itemLabel(it, 80)}>
            <i className={it.benchmark ? 'cmp-dash' : 'cmp-line'} style={{ color: it.color }} />
            <span title={it.asset.name}>{itemLabel(it)}</span>
            {(() => {
              const v = values ? values[it.symbol] : it.metrics.total;
              return <span className={'num ' + ((v ?? 0) >= 0 ? 'up' : 'down')}>{it.state === 'ready' && v != null ? pct(v) : '—'}</span>;
            })()}
          </button>
        );
      })}
    </div>
  );
}
