/**
 * Matemática do comparador: transforma históricos em curvas comparáveis e calcula
 * os indicadores de risco e retorno no período escolhido.
 *
 * Preços viram curva pelo fechamento. Taxas viram curva por capitalização:
 * - CDI (% a.a., base 252): cada pregão rende (1 + taxa)^(1/252)
 * - IPCA (% no mês): cada mês multiplica por (1 + taxa), lançado no fim do mês
 */
import type { Asset, History, Period } from '../types';

export interface Point { t: number; v: number }

export type ComparePeriod = '1M' | '3M' | '6M' | '1A' | '2A' | '5A' | 'MAX';
export const COMPARE_PERIODS: [ComparePeriod, string][] = [['1M', '1M'], ['3M', '3M'], ['6M', '6M'], ['1A', '1A'], ['2A', '2A'], ['5A', '5A'], ['MAX', 'Máx']];

/** Histórico a pedir ao backend e janela (em dias corridos) a recortar dele. */
export const periodSource = (p: ComparePeriod): { load: Period; days?: number } =>
  p === '2A' ? { load: '5A', days: 730 } : { load: p };

const DAY = 86400;
const toDay = (t: number) => Math.floor(t / DAY) * DAY;

/** Curva de valor (índice ou preço) a partir do histórico, já em datas diárias e sem repetições. */
export function curveFrom(a: Asset, h: History): Point[] {
  const bars = [...h.bars].sort((x, y) => x.time - y.time);
  const out: Point[] = [];
  const push = (t: number, v: number) => {
    const d = toDay(t);
    if (out.length && out[out.length - 1].t === d) out[out.length - 1].v = v;
    else out.push({ t: d, v });
  };
  if (a.symbol === 'IPCA') {
    let idx = 100;
    if (bars.length) push(bars[0].time, idx);
    for (const b of bars) {
      idx *= 1 + b.close / 100;
      const end = new Date(b.time * 1000);
      push(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0) / 1000, idx); // último dia do mês
    }
    return out;
  }
  if (a.cls === 'rate') {
    let idx = 100;
    bars.forEach((b, i) => {
      if (i > 0) idx *= (1 + bars[i - 1].close / 100) ** (1 / 252);
      push(b.time, idx);
    });
    return out;
  }
  for (const b of bars) if (isFinite(b.close) && b.close > 0) push(b.time, b.close);
  return out;
}

/** Recorta as curvas para a mesma janela: começa onde todas já têm dado (comparação justa). */
export function alignStart(curves: Point[][], days?: number): Point[][] {
  const nonEmpty = curves.filter((c) => c.length > 1);
  if (!nonEmpty.length) return curves;
  const lastT = Math.max(...nonEmpty.map((c) => c[c.length - 1].t));
  let start = Math.max(...nonEmpty.map((c) => c[0].t));
  if (days) start = Math.max(start, lastT - days * DAY);
  return curves.map((c) => {
    const i = c.findIndex((p) => p.t >= start);
    if (i < 0) return [];
    // inclui o último ponto antes do início para a curva começar exatamente na base
    return c.slice(Math.max(0, i > 0 && c[i].t > start ? i - 1 : i));
  });
}

/** Frequência comum das curvas: históricos longos chegam semanais ou mensais. */
export interface Step { label: 'dia' | 'semana' | 'mês'; perYear: number; bucketDays: number }
const STEPS: Step[] = [
  { label: 'dia', perYear: 252, bucketDays: 1 },
  { label: 'semana', perYear: 52, bucketDays: 7 },
  { label: 'mês', perYear: 12, bucketDays: 30.44 },
];

const medianGapDays = (c: Point[]) => {
  if (c.length < 3) return 1;
  const gaps = c.slice(1).map((p, i) => (p.t - c[i].t) / DAY).sort((a, b) => a - b);
  return gaps[gaps.length >> 1];
};

/** A frequência mais espaçada entre as curvas de preço (taxas, como CDI e IPCA, não contam). */
export function commonStep(priceCurves: Point[][]): Step {
  const g = Math.max(1, ...priceCurves.filter((c) => c.length > 2).map(medianGapDays));
  return g <= 1.6 ? STEPS[0] : g <= 8 ? STEPS[1] : STEPS[2];
}

/** Reamostra para a frequência dada (último valor de cada semana ou mês), mantendo o primeiro ponto. */
export function resample(c: Point[], step: Step): Point[] {
  if (step.bucketDays === 1 || c.length < 2) return c;
  const key = (t: number) => {
    const d = new Date(t * 1000);
    return step.label === 'mês' ? d.getUTCFullYear() * 12 + d.getUTCMonth() : Math.floor((t / DAY + 3) / 7); // semanas de segunda a domingo
  };
  const out: Point[] = [c[0]];
  for (let i = 1; i < c.length; i++) {
    const p = c[i];
    if (key(p.t) === key(out[out.length - 1].t) && out.length > 1) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}

/** Rentabilidade acumulada em % desde o primeiro ponto. */
export const cumulative = (c: Point[]): Point[] => (c.length ? c.map((p) => ({ t: p.t, v: (p.v / c[0].v - 1) * 100 })) : []);

export interface Metrics {
  total?: number;
  annual?: number;
  pctCdi?: number;
  vol?: number;
  maxDD?: number;
  sharpe?: number;
  positive?: number;
  best?: number;
  worst?: number;
}

/**
 * Indicadores de uma curva. `cdi` é a curva do CDI na mesma janela (para Sharpe e % do CDI);
 * `perYear` é o número de períodos por ano da curva (252 diária, 52 semanal, 12 mensal).
 */
export function metrics(c: Point[], isRate: boolean, cdi?: Point[], perYear = 252): Metrics {
  if (c.length < 2) return {};
  const first = c[0], last = c[c.length - 1];
  const years = Math.max((last.t - first.t) / (365.25 * DAY), 1 / 365);
  const total = (last.v / first.v - 1) * 100;
  const annual = ((last.v / first.v) ** (1 / years) - 1) * 100;
  const cdiTotal = cdi && cdi.length > 1 ? (cdi[cdi.length - 1].v / cdi[0].v - 1) * 100 : undefined;
  const cdiAnnual = cdi && cdi.length > 1 ? ((cdi[cdi.length - 1].v / cdi[0].v) ** (1 / years) - 1) * 100 : undefined;
  const pctCdi = cdiTotal && cdiTotal > 0 ? (total / cdiTotal) * 100 : undefined;
  if (isRate) return { total, annual, pctCdi };

  const rets: number[] = [];
  for (let i = 1; i < c.length; i++) rets.push(c[i].v / c[i - 1].v - 1);
  const mean = rets.reduce((s, r) => s + r, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((s, r) => s + (r - mean) ** 2, 0) / Math.max(1, rets.length - 1));
  const vol = sd * Math.sqrt(perYear) * 100;
  let peak = first.v, maxDD = 0;
  for (const p of c) { if (p.v > peak) peak = p.v; maxDD = Math.min(maxDD, (p.v / peak - 1) * 100); }
  return {
    total, annual, pctCdi, vol, maxDD,
    sharpe: vol > 0 && cdiAnnual != null ? (annual - cdiAnnual) / vol : undefined,
    positive: (rets.filter((r) => r > 0).length / rets.length) * 100,
    best: Math.max(...rets) * 100,
    worst: Math.min(...rets) * 100,
  };
}
