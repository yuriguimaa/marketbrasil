import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';

/** Passo de eixo "redondo" (1, 2, 2,5 ou 5 × 10^n) próximo do valor pedido. */
const niceStep = (raw: number) => {
  if (!(raw > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};

export type LineSeries = { name: string; color: string; values: number[]; dashed?: boolean };

/** Gráfico de linhas em SVG, com cruz e leitura de valores sob o ponteiro. */
export function LineChart({ series, xLabel, yFmt, height = 260, ticks = 6 }: {
  series: LineSeries[];
  xLabel: (i: number) => string;
  yFmt: (v: number) => string;
  height?: number;
  ticks?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = Math.max(...series.map((s) => s.values.length), 1);
  const all = series.flatMap((s) => s.values).filter(isFinite);
  const rawMax = Math.max(...all, 0);
  const rawMin = Math.min(...all, 0);
  const step = niceStep((rawMax - rawMin) / 4);
  const max = Math.ceil(rawMax / step) * step;
  const min = Math.floor(rawMin / step) * step;
  const pad = { l: 64, r: 12, t: 12, b: 26 };
  const iw = w - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (n <= 1 ? 0 : (i / (n - 1)) * iw);
  const y = (v: number) => pad.t + ih - ((v - min) / (max - min || 1)) * ih;
  const yTicks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + step * i);
  const xTicks = Array.from(new Set(Array.from({ length: ticks }, (_, i) => Math.round((i * (n - 1)) / Math.max(1, ticks - 1)))));

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left - pad.l) / iw) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  return (
    <div className="lc" ref={box}>
      <svg width={w} height={height} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img"
        aria-label={series.map((s) => `${s.name}: ${yFmt(s.values[s.values.length - 1])} no fim`).join('; ')}>
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} className="lc-grid" />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="lc-axis">{yFmt(v)}</text>
          </g>
        ))}
        {xTicks.map((i) => <text key={i} x={x(i)} y={height - 8} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} className="lc-axis">{xLabel(i)}</text>)}
        {series.map((s) => (
          <path key={s.name} d={s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')}
            fill="none" stroke={s.color} strokeWidth={s.dashed ? 1.5 : 2} strokeDasharray={s.dashed ? '4 4' : undefined} strokeLinejoin="round" />
        ))}
        {hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} className="lc-cross" />
            {series.map((s) => isFinite(s.values[hover]) && <circle key={s.name} cx={x(hover)} cy={y(s.values[hover])} r={3.5} fill={s.color} />)}
          </g>
        )}
      </svg>
      {hover != null && (
        <div className="lc-tip" style={{ left: Math.min(x(hover) + 12, w - 190) }}>
          <b>{xLabel(hover)}</b>
          {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}<em className="num">{yFmt(s.values[hover])}</em></span>)}
        </div>
      )}
      <div className="lc-legend">
        {series.map((s) => <span key={s.name}><i style={{ background: s.color, opacity: s.dashed ? 0.7 : 1 }} />{s.name}</span>)}
      </div>
    </div>
  );
}

/** Barras horizontais em HTML; aceita valores negativos (eixo no zero) e destaca itens marcados. */
export function BarList({ data, fmt, label }: { data: [string, number, boolean?][]; fmt: (v: number) => string; label: string }) {
  const max = Math.max(...data.map((d) => d[1]), 0);
  const min = Math.min(...data.map((d) => d[1]), 0);
  const span = max - min || 1;
  const zero = (-min / span) * 100;
  return (
    <div className="bars" role="list" aria-label={label}>
      {data.map(([name, v, mark]) => {
        const style = { '--l': `${v < 0 ? zero - (-v / span) * 100 : zero}%`, '--w': `${(Math.abs(v) / span) * 100}%` } as CSSProperties;
        return (
          <div key={name} className={'bar-row' + (mark ? ' mark' : '') + (v < 0 ? ' neg' : '')} role="listitem">
            <span className="bar-name">{name}</span>
            <span className="bar-track" style={style}><i /></span>
            <span className="bar-val num">{fmt(v)}</span>
          </div>
        );
      })}
    </div>
  );
}
