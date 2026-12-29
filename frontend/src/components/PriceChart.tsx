import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createChart, CrosshairMode, LineStyle,
  type IChartApi, type ISeriesApi, type SeriesType, type Time, type DeepPartial, type ChartOptions, type Logical,
} from 'lightweight-charts';
import type { Asset, Bar, History, Period } from '../types';
import { bollinger, ema, macd, rsi, sma, supportResistance, vwap } from '../lib/indicators';
import { autoDecimals, compact, dirClass, num, pct, price } from '../lib/format';
import { attachPan } from '../lib/pan';
import { attachMeasure, spanLabel, type Span } from '../lib/measure';
import { tzOffsetMin } from '../lib/marketHours';
import { loadHistory, useMarket } from '../services/marketData';
import { Seg, SourceTag } from './ui';

export const PERIODS: Period[] = ['1D', '1S', '1M', '3M', '6M', '1A', '5A', 'MAX'];
type ChartType = 'candle' | 'line' | 'area';
type Ind = 'mm20' | 'mm50' | 'mm200' | 'ema9' | 'bb' | 'vwap' | 'sr' | 'rsi' | 'macd' | 'vol';

const IND_META: [Ind, string, string][] = [
  ['vol', 'Volume', '#3a4558'],
  ['mm20', 'MM20', '#e9b949'],
  ['mm50', 'MM50', '#4c8dff'],
  ['mm200', 'MM200', '#c084fc'],
  ['ema9', 'MME9', '#2dd4bf'],
  ['bb', 'Bollinger', '#7c8aa5'],
  ['vwap', 'VWAP', '#f472b6'],
  ['sr', 'Sup./Res.', '#a0a8b6'],
  ['rsi', 'RSI', '#e9b949'],
  ['macd', 'MACD', '#4c8dff'],
];

export const chartTheme = (height: number): DeepPartial<ChartOptions> => ({
  height,
  layout: { background: { color: 'transparent' }, textColor: '#7d8696', fontFamily: 'Inter, system-ui, sans-serif', fontSize: 11, attributionLogo: false },
  grid: { vertLines: { color: 'rgba(34,42,55,0.45)' }, horzLines: { color: 'rgba(34,42,55,0.45)' } },
  rightPriceScale: { borderColor: '#222a37' },
  timeScale: { borderColor: '#222a37', rightOffset: 4, fixLeftEdge: true },
  crosshair: {
    mode: CrosshairMode.Normal,
    vertLine: { color: '#4a5468', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#232b38' },
    horzLine: { color: '#4a5468', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#232b38' },
  },
  localization: { locale: 'pt-BR' },
});

const UP = '#1fbf75', DOWN = '#ef4552';
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Converte horário UTC para o fuso do mercado (o eixo do gráfico é exibido "como UTC"). */
const shiftFor = (a: Asset, intraday: boolean) => {
  if (!intraday) return 0;
  const tz = a.market === 'US' ? 'America/New_York' : 'America/Sao_Paulo';
  return tzOffsetMin(tz) * 60;
};

/** Período marcado: posição na tela e valores das duas pontas (fechamento a fechamento). */
interface Measure { x1: number; x2: number; y1: number; y2: number; w: number; h: number; t1: number; t2: number; v1: number; v2: number }

function MeasureOverlay({ m, asset, intraday }: { m: Measure; asset: Asset; intraday: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [lw, setLw] = useState(220);
  useEffect(() => { if (ref.current) setLw(ref.current.offsetWidth); }, [m]);
  const diff = m.v2 - m.v1;
  const dir = dirClass(diff);
  // o rótulo acompanha a parte visível do período, sem sair do gráfico
  const mid = (Math.max(0, m.x1) + Math.min(m.w, m.x2)) / 2;
  const left = Math.max(4, Math.min(m.w - lw - 4, mid - lw / 2));
  const rate = asset.unit === 'PCT';
  return (
    <div className={'measure ' + dir} style={{ width: m.w, height: m.h }}>
      <div className="measure-band" style={{ left: m.x1, width: m.x2 - m.x1 }} />
      <i style={{ left: m.x1, top: m.y1 }} /><i style={{ left: m.x2, top: m.y2 }} />
      {m.x2 > 0 && m.x1 < m.w && (
        <div ref={ref} className="measure-label num" role="status" style={{ left }}>
          <b>{diff > 0 ? '+' : ''}{num(diff, autoDecimals(m.v1, asset))}{rate ? ' p.p.' : <> ({pct((m.v2 / m.v1 - 1) * 100)})</>} {diff > 0 ? '↑' : diff < 0 ? '↓' : ''}</b>
          <span>{spanLabel(m.t1, m.t2, intraday)}</span>
        </div>
      )}
    </div>
  );
}

interface Props {
  asset: Asset;
  height?: number;
  defaultPeriod?: Period;
  full?: boolean;
  defaultType?: ChartType;
  onHistory?: (h: History) => void;
}

export function PriceChart({ asset, height = 380, defaultPeriod = '1D', full = false, defaultType, onHistory }: Props) {
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const [type, setType] = useState<ChartType>(defaultType ?? (full ? 'candle' : 'area'));
  const [inds, setInds] = useState<Set<Ind>>(() => new Set<Ind>(full ? ['vol', 'mm20', 'mm50', 'rsi'] : ['vol']));
  const [hist, setHist] = useState<History | null>(null);
  const [legend, setLegend] = useState<Bar | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const q = useMarket((s) => s.quotes[asset.symbol]);

  const boxRef = useRef<HTMLDivElement>(null);
  const rsiRef = useRef<HTMLDivElement>(null);
  const macdRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const livePx = useRef<number | null>(null);
  const liveHi = useRef<number | null>(null);
  const liveLo = useRef<number | null>(null);
  const liveTime = useRef<Time | null>(null);
  const animRef = useRef(0);
  const revealedBars = useRef<unknown>(null);
  const [pulse, setPulse] = useState<{ n: number; x: number; y: number; dir: 'up' | 'down'; price: number } | null>(null);
  const spanRef = useRef<Span | null>(null);
  const placeMeasure = useRef<() => void>(() => {});
  const [measure, setMeasure] = useState<Measure | null>(null);
  const mainSeries = useRef<ISeriesApi<'Candlestick'> | ISeriesApi<'Line'> | ISeriesApi<'Area'> | null>(null);

  useEffect(() => { setPeriod(defaultPeriod); }, [asset.symbol]); // eslint-disable-line

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    loadHistory(asset.symbol, period).then((h) => {
      if (!alive) return;
      setHist(h); setLoading(false); onHistory?.(h);
    }).catch((e: Error) => {
      if (!alive) return;
      setLoading(false); setError(e.message || 'Falha ao carregar o histórico.');
    });
    return () => { alive = false; };
  }, [asset.symbol, period, retry]); // eslint-disable-line

  const bars = useMemo(() => {
    if (!hist) return [];
    const sh = shiftFor(asset, hist.intraday);
    return hist.bars.map((b) => ({ ...b, time: b.time + sh }));
  }, [hist, asset]);

  // 1M, 3M e 6M não têm pregões para as médias longas: elas saem do histórico de 1 ano e só o trecho visível é desenhado
  const [year, setYear] = useState<Bar[]>([]);
  const needYear = (period === '1M' || period === '3M' || period === '6M') && ['mm20', 'mm50', 'mm200'].some((k) => inds.has(k as never));
  useEffect(() => {
    let alive = true;
    setYear([]);
    if (needYear) loadHistory(asset.symbol, '1A').then((h) => { if (alive) setYear(h.bars); }, () => {});
    return () => { alive = false; };
  }, [asset.symbol, needYear]);

  const showRsi = full && inds.has('rsi');
  const showMacd = full && inds.has('macd');

  // Constrói os gráficos
  useEffect(() => {
    const el = boxRef.current;
    if (!el || !bars.length) return;
    const fmt = (p: number) => price(p, asset);
    const chart = createChart(el, {
      ...chartTheme(height),
      width: el.clientWidth,
      localization: { locale: 'pt-BR', priceFormatter: fmt },
      timeScale: { borderColor: '#222a37', rightOffset: 3, timeVisible: hist?.intraday, secondsVisible: false },
    });
    chartRef.current = chart;
    // reinicia o estado da vela ao vivo e anima a entrada quando chegam dados novos
    livePx.current = null; liveHi.current = null; liveLo.current = null; liveTime.current = null;
    setPulse(null);
    if (revealedBars.current !== bars && !reducedMotion()) {
      el.animate([{ clipPath: 'inset(0 100% 0 0)', opacity: 0.4 }, { clipPath: 'inset(0 0 0 0)', opacity: 1 }],
        { duration: 700, easing: 'cubic-bezier(.16,.84,.3,1)' });
    }
    if (revealedBars.current !== bars) { spanRef.current = null; setMeasure(null); }
    revealedBars.current = bars;
    const up = bars[bars.length - 1].close >= bars[0].open;
    const data = bars.map((b) => ({ ...b, time: b.time as Time }));
    const pf = { type: 'custom' as const, formatter: fmt, minMove: asset.unit === 'PCT' ? 0.01 : 10 ** -(asset.decimals ?? (bars[0].close < 1 ? 4 : 2)) };

    let main: ISeriesApi<'Candlestick'> | ISeriesApi<'Line'> | ISeriesApi<'Area'>;
    if (type === 'candle') {
      main = chart.addCandlestickSeries({ upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, priceFormat: pf });
      main.setData(data);
    } else if (type === 'line') {
      main = chart.addLineSeries({ color: up ? UP : DOWN, lineWidth: 2, priceFormat: pf, lastValueVisible: true });
      main.setData(data.map((b) => ({ time: b.time, value: b.close })));
    } else {
      const c = up ? UP : DOWN;
      main = chart.addAreaSeries({ lineColor: c, topColor: up ? 'rgba(31,191,117,0.18)' : 'rgba(239,69,82,0.18)', bottomColor: 'rgba(0,0,0,0)', lineWidth: 2, priceFormat: pf });
      main.setData(data.map((b) => ({ time: b.time, value: b.close })));
    }
    mainSeries.current = main;

    if (hist?.intraday && hist.bars.length && q) {
      main.createPriceLine({ price: q.prevClose, color: '#4a5468', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'Fech. ant.' });
    }

    if (inds.has('vol') && bars.some((b) => b.volume > 0)) {
      const v = chart.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
      chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      v.setData(bars.map((b) => ({ time: b.time as Time, value: b.volume, color: b.close >= b.open ? 'rgba(31,191,117,0.35)' : 'rgba(239,69,82,0.35)' })));
    }
    const priced: ISeriesApi<SeriesType>[] = [main];
    const line = (pts: { time: number; value: number }[], color: string, width: 1 | 2 = 1, style = LineStyle.Solid) => {
      const s = chart.addLineSeries({ color, lineWidth: width, lineStyle: style, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: pf });
      s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
      priced.push(s);
    };
    const avg = (n: number) => {
      const own = sma(bars, n);
      const seen = new Set(bars.map((b) => b.time));
      const sh = shiftFor(asset, false);
      const long = needYear ? sma(year, n).map((p) => ({ ...p, time: p.time + sh })).filter((p) => seen.has(p.time)) : [];
      return long.length > own.length ? long : own;
    };
    if (inds.has('mm20')) line(avg(20), '#e9b949');
    if (inds.has('mm50')) line(avg(50), '#4c8dff');
    if (inds.has('mm200')) line(avg(200), '#c084fc');
    if (inds.has('ema9')) line(ema(bars, 9), '#2dd4bf');
    if (inds.has('bb')) {
      const bb = bollinger(bars);
      line(bb.up, '#7c8aa5', 1, LineStyle.Dashed); line(bb.mid, '#56607a', 1, LineStyle.Dotted); line(bb.lo, '#7c8aa5', 1, LineStyle.Dashed);
    }
    if (inds.has('vwap')) line(vwap(bars, !!hist?.intraday), '#f472b6', 2);
    if (inds.has('sr')) {
      const sr = supportResistance(bars);
      sr.resistances.forEach((p) => main.createPriceLine({ price: p, color: 'rgba(239,69,82,0.6)', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'R' }));
      sr.supports.forEach((p) => main.createPriceLine({ price: p, color: 'rgba(31,191,117,0.6)', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'S' }));
    }

    chart.timeScale().fitContent();
    chart.subscribeCrosshairMove((p) => {
      if (!p.time) { setLegend(null); return; }
      const b = bars.find((x) => x.time === (p.time as number));
      setLegend(b ?? null);
    });

    // Período marcado: guarda as posições no tempo e redesenha quando o gráfico se move ou o preço muda
    const pointAt = (i: number) => {
      const d = main.dataByIndex(i) as { time: Time; value?: number; close?: number } | null;
      const v = d?.close ?? d?.value;
      const x = chart.timeScale().logicalToCoordinate(i as Logical);
      const y = v == null ? null : main.priceToCoordinate(v);
      return d && v != null && x != null && y != null ? { x, y, v, t: Number(d.time) } : null;
    };
    const place = () => {
      const sp = spanRef.current;
      const a = sp && pointAt(sp.from), b = sp && pointAt(sp.to);
      setMeasure(a && b ? { x1: a.x, x2: b.x, y1: a.y, y2: b.y, t1: a.t, t2: b.t, v1: a.v, v2: b.v, w: chart.timeScale().width(), h: height - chart.timeScale().height() } : null);
    };
    placeMeasure.current = place;
    let placeRaf = 0;
    // a escala de preços só se ajusta no desenho seguinte
    const placeSoon = () => { if (!spanRef.current) return; cancelAnimationFrame(placeRaf); placeRaf = requestAnimationFrame(() => { placeRaf = requestAnimationFrame(place); }); };
    const detachMeasure = attachMeasure(el, chart, () => main.data().length - 1, (sp) => { spanRef.current = sp; place(); });
    chart.timeScale().subscribeVisibleLogicalRangeChange(placeSoon);
    chart.timeScale().subscribeSizeChange(placeSoon);
    placeSoon();

    // Sub-gráficos sincronizados
    const subs: IChartApi[] = [];
    const mkSub = (node: HTMLDivElement | null) => {
      if (!node) return null;
      const c = createChart(node, { ...chartTheme(110), width: node.clientWidth, timeScale: { visible: false, borderColor: '#222a37' }, handleScale: false, handleScroll: false });
      subs.push(c);
      return c;
    };
    // os indicadores começam depois das velas: os primeiros dias entram vazios para cada ponto cair no seu dia
    const onBars = <T extends { time: number }>(pts: T[]) => {
      const at = new Map(pts.map((p) => [p.time, p]));
      return bars.map((b) => ({ ...at.get(b.time), time: b.time as Time }));
    };
    const rc = showRsi ? mkSub(rsiRef.current) : null;
    if (rc) {
      const s = rc.addLineSeries({ color: '#e9b949', lineWidth: 1, priceLineVisible: false });
      s.setData(onBars(rsi(bars)));
      s.createPriceLine({ price: 70, color: 'rgba(239,69,82,0.5)', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
      s.createPriceLine({ price: 30, color: 'rgba(31,191,117,0.5)', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
    }
    const mc = showMacd ? mkSub(macdRef.current) : null;
    if (mc) {
      const m = macd(bars);
      const h = mc.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
      h.setData(onBars(m.hist.map((p) => ({ ...p, color: p.value >= 0 ? 'rgba(31,191,117,0.5)' : 'rgba(239,69,82,0.5)' }))));
      const l1 = mc.addLineSeries({ color: '#4c8dff', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      l1.setData(onBars(m.macd));
      const l2 = mc.addLineSeries({ color: '#e9b949', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      l2.setData(onBars(m.signal));
    }
    // a escala de preços precisa ter a mesma largura em todos, senão os dias não ficam um embaixo do outro
    let scaleW = 0;
    const alignScales = () => {
      if (!subs.length) return;
      const all = [chart, ...subs];
      const w = Math.max(...all.map((c) => c.priceScale('right').width()));
      if (w <= scaleW) return;
      scaleW = w;
      all.forEach((c) => c.priceScale('right').applyOptions({ minimumWidth: w }));
    };
    const syncRange = (r: any) => { alignScales(); if (r) subs.forEach((c) => c.timeScale().setVisibleLogicalRange(r)); };
    chart.timeScale().subscribeVisibleLogicalRangeChange(syncRange);
    subs.forEach((c) => c.timeScale().fitContent());
    syncRange(chart.timeScale().getVisibleLogicalRange());
    // as larguras só existem depois do primeiro desenho
    let raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => syncRange(chart.timeScale().getVisibleLogicalRange())); });

    const detachPan = attachPan([el, showRsi ? rsiRef.current : null, showMacd ? macdRef.current : null], chart, { series: priced, onMove: () => { placeSoon(); setPulse(null); } });

    const ro = new ResizeObserver(() => {
      chart.applyOptions({ width: el.clientWidth });
      subs.forEach((c, i) => { const n = [rsiRef.current, macdRef.current].filter(Boolean)[i]; if (n) c.applyOptions({ width: n.clientWidth }); });
    });
    ro.observe(el);
    return () => { cancelAnimationFrame(raf); cancelAnimationFrame(placeRaf); detachMeasure(); detachPan(); placeMeasure.current = () => {}; ro.disconnect(); chart.remove(); subs.forEach((c) => c.remove()); chartRef.current = null; mainSeries.current = null; };
  }, [bars, year, type, inds, height, showRsi, showMacd]); // eslint-disable-line

  // Atualização em tempo real da última barra, animada: a vela/linha "anda" até o novo preço
  // e um pulso verde/vermelho marca a alta ou a queda no ponto atual.
  useEffect(() => {
    const s = mainSeries.current;
    const chart = chartRef.current;
    if (!s || !chart || !q || !bars.length || !hist) return;
    if (period === '5A' || period === 'MAX') return;
    // não mistura histórico fictício com cotação real (e vice-versa)
    if ((hist.source === 'demo') !== (q.source === 'demo')) return;
    const prev = bars[bars.length - 1];
    // duração de uma vela (menor intervalo entre as últimas barras)
    let span = Infinity;
    for (let i = Math.max(1, bars.length - 6); i < bars.length; i++) span = Math.min(span, bars[i].time - bars[i - 1].time);
    if (!isFinite(span) || span <= 0) span = hist.intraday ? 300 : 86400;
    // cotação mais nova que a última vela: abre uma vela nova em vez de sobrescrever a anterior
    const tq = Math.floor(q.updatedAt / 1000) + shiftFor(asset, hist.intraday);
    const k = Math.floor((tq - prev.time) / span);
    const fresh = k >= 1;
    if (fresh && k > (hist.intraday ? 500 : 7)) return; // cotação muito distante do histórico: não emenda
    const time = (fresh ? prev.time + k * span : prev.time) as Time;
    const open = fresh ? prev.close : prev.open;
    if (liveTime.current !== time) { liveTime.current = time; liveHi.current = null; liveLo.current = null; livePx.current = null; }
    const to = q.price;
    const from = livePx.current ?? prev.close;
    livePx.current = to;
    const paint = (v: number) => {
      liveHi.current = Math.max(liveHi.current ?? (fresh ? open : prev.high), v);
      liveLo.current = Math.min(liveLo.current ?? (fresh ? open : prev.low), v);
      try {
        if (type === 'candle') (s as ISeriesApi<'Candlestick'>).update({ time, open, high: liveHi.current, low: liveLo.current, close: v });
        else (s as ISeriesApi<'Line'>).update({ time, value: v });
        if (spanRef.current) placeMeasure.current();
      } catch { /* série recriada */ }
    };
    cancelAnimationFrame(animRef.current);
    if (from === to || reducedMotion()) { paint(to); return; }
    const t0 = performance.now(), dur = 520;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      paint(from + (to - from) * e);
      if (k < 1) { animRef.current = requestAnimationFrame(step); return; }
      const x = chart.timeScale().timeToCoordinate(time);
      const y = s.priceToCoordinate(to);
      if (x != null && y != null) setPulse((p) => ({ n: (p?.n ?? 0) + 1, x, y, dir: to > from ? 'up' : 'down', price: to }));
    };
    animRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animRef.current);
  }, [q?.price, bars, year, type, inds]); // eslint-disable-line

  const toggle = (i: Ind) => setInds((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; });
  const lb = legend ?? bars[bars.length - 1];
  // mesma regra de cor das velas: fechou acima da abertura (ou igual) é alta
  const ups = useMemo(() => bars.filter((b) => b.close >= b.open).length, [bars]);
  const candles = type === 'candle' && asset.unit !== 'PCT' && bars.length > 0;

  return (
    <div>
      <div className="chart-toolbar">
        <Seg value={period} options={PERIODS} onChange={setPeriod} />
        <Seg value={type} options={[['candle', 'Velas'], ['line', 'Linha'], ['area', 'Área']]} onChange={setType} />
        {candles && (
          <div className="candle-key num">
            <span title="Fechou acima da abertura"><i className="up" aria-hidden="true" />Alta <b>{ups}</b></span>
            <span title="Fechou abaixo da abertura"><i className="down" aria-hidden="true" />Queda <b>{bars.length - ups}</b></span>
          </div>
        )}
        <div style={{ flex: 1 }} />
        <span className="measure-hint dim"><span className="by-mouse" title="Shift + arrastar também move o gráfico. Duplo clique volta ao início.">Arraste para medir · Ctrl + arrastar move</span><span className="by-touch">Segure e arraste para medir um período</span></span>
        {hist && <span className="dim" style={{ fontSize: 11 }}>Histórico <SourceTag source={hist.source} /></span>}
      </div>
      {full && (
        <div className="chart-toolbar" style={{ paddingTop: 8, paddingBottom: 8 }}>
          <div className="ind-toggles">
            {IND_META.map(([k, l, c]) => (
              <button key={k} className={'chip' + (inds.has(k) ? ' on' : '')} onClick={() => toggle(k)} aria-pressed={inds.has(k)}>
                <i style={{ background: c }} />{l}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="chart-box">
        {lb && (
          <div className="chart-legend num">
            <span>A <b>{price(lb.open, asset)}</b></span>
            <span>M <b>{price(lb.high, asset)}</b></span>
            <span>m <b>{price(lb.low, asset)}</b></span>
            <span>F <b className={lb.close >= lb.open ? 'up' : 'down'}>{price(lb.close, asset)}</b></span>
            {candles && lb.open > 0 && <span className={lb.close >= lb.open ? 'up' : 'down'}>{lb.close >= lb.open ? '▲ Vela de alta' : '▼ Vela de queda'} {pct((lb.close / lb.open - 1) * 100)}</span>}
            {lb.volume > 0 && <span>Vol <b>{compact(lb.volume)}</b></span>}
          </div>
        )}
        <div ref={boxRef} className="measurable" role="img" aria-label={`Gráfico de preços de ${asset.symbol}, período ${period}`} aria-busy={loading}
          style={{ height, opacity: loading ? 0.5 : 1, transition: 'opacity .15s' }} />
        {measure && <MeasureOverlay m={measure} asset={asset} intraday={!!hist?.intraday} />}
        {pulse && (
          <div key={pulse.n} className={'tick-pulse ' + pulse.dir} style={{ left: pulse.x, top: pulse.y }} aria-hidden="true">
            <i /><i />
            <span className="tick-delta num">{pulse.dir === 'up' ? '▲' : '▼'} {price(pulse.price, asset)}</span>
          </div>
        )}
        {error && (
          <div className="chart-error" role="alert">
            <span>Não foi possível carregar o gráfico: {error}</span>
            <button className="btn sm" onClick={() => setRetry((n) => n + 1)}>Tentar novamente</button>
          </div>
        )}
      </div>
      {showRsi && <><div className="subchart-label">RSI (14) <span style={{ color: '#e9b949' }}>—</span></div><div ref={rsiRef} style={{ height: 110 }} /></>}
      {showMacd && <><div className="subchart-label">MACD (12, 26, 9) <span style={{ color: '#4c8dff' }}>MACD</span><span style={{ color: '#e9b949' }}>Sinal</span></div><div ref={macdRef} style={{ height: 110 }} /></>}
    </div>
  );
}
