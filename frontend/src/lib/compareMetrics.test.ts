import { describe, expect, it } from 'vitest';
import type { Asset, History } from '../types';
import { alignStart, commonStep, cumulative, curveFrom, metrics, resample, type Point } from './compareMetrics';

const DAY = 86400;
const asset = (symbol: string, cls: Asset['cls']) => ({ symbol, cls }) as Asset;
const hist = (closes: number[], step = DAY, start = 1_700_006_400): History => ({
  symbol: 'X', period: '1A', intraday: false, source: 'live',
  bars: closes.map((c, i) => ({ time: start + i * step, open: c, high: c, low: c, close: c, volume: 0 })),
});
/** Série que rende `r` por período, começando em 100. */
const growth = (n: number, r: number, step = DAY): Point[] => Array.from({ length: n }, (_, i) => ({ t: i * step, v: 100 * (1 + r) ** i }));

describe('curveFrom', () => {
  it('preço vira curva pelo fechamento', () => {
    const c = curveFrom(asset('PETR4', 'stock'), hist([10, 11, 12]));
    expect(c.map((p) => p.v)).toEqual([10, 11, 12]);
  });

  it('CDI capitaliza por pregão na base 252', () => {
    // 252 pregões a 10% a.a. rendem 10% no ano
    const c = curveFrom(asset('CDI', 'rate'), hist(Array(253).fill(10)));
    expect(c[c.length - 1].v / c[0].v).toBeCloseTo(1.1, 6);
  });

  it('IPCA capitaliza mês a mês: 12 meses de 0,5% dão 6,17%', () => {
    const months = Array.from({ length: 12 }, (_, i) => Date.UTC(2026, i, 1) / 1000);
    const h: History = { ...hist([]), bars: months.map((t) => ({ time: t, open: 0.5, high: 0.5, low: 0.5, close: 0.5, volume: 0 })) };
    const c = curveFrom(asset('IPCA', 'rate'), h);
    expect((c[c.length - 1].v / c[0].v - 1) * 100).toBeCloseTo(6.17, 2);
  });
});

describe('alignStart', () => {
  it('começa todas as curvas onde a mais curta começa', () => {
    const longa = growth(10, 0.01);
    const curta = growth(5, 0.01).map((p) => ({ ...p, t: p.t + 5 * DAY }));
    const [a, b] = alignStart([longa, curta]);
    expect(a[0].t).toBe(5 * DAY);
    expect(b[0].t).toBe(5 * DAY);
  });

  it('corta pela janela de dias pedida', () => {
    const [a] = alignStart([growth(100, 0)], 30);
    expect(a[0].t).toBe(69 * DAY);
  });
});

describe('frequência comum', () => {
  it('detecta séries semanais e mensais', () => {
    expect(commonStep([growth(60, 0, DAY)]).label).toBe('dia');
    expect(commonStep([growth(60, 0, 7 * DAY)]).label).toBe('semana');
    expect(commonStep([growth(60, 0, 30 * DAY)]).label).toBe('mês');
  });

  it('a série mais espaçada define a frequência de todas', () => {
    expect(commonStep([growth(60, 0, DAY), growth(60, 0, 7 * DAY)]).perYear).toBe(52);
  });

  it('reamostrar diário para semanal mantém o primeiro e o último valor', () => {
    const d = growth(70, 0.001);
    const w = resample(d, commonStep([growth(10, 0, 7 * DAY)]));
    expect(w[0]).toEqual(d[0]);
    expect(w[w.length - 1]).toEqual(d[d.length - 1]);
    expect(w.length).toBeLessThan(15);
  });
});

describe('metrics', () => {
  it('rentabilidade total e acumulada', () => {
    const c = growth(11, 0.01);
    expect(metrics(c, false).total).toBeCloseTo(10.462, 3);
    expect(cumulative(c)[10].v).toBeCloseTo(10.462, 3);
  });

  it('série sem oscilação tem volatilidade e drawdown zero', () => {
    const m = metrics(growth(30, 0), false);
    expect(m.vol).toBe(0);
    expect(m.maxDD).toBe(0);
    expect(m.sharpe).toBeUndefined();
  });

  it('máximo drawdown mede a pior queda desde o topo', () => {
    const c = [100, 120, 90, 110].map((v, i) => ({ t: i * DAY, v }));
    expect(metrics(c, false).maxDD).toBeCloseTo(-25, 6);
  });

  it('volatilidade anualiza conforme a frequência da série', () => {
    const zigzag = Array.from({ length: 100 }, (_, i) => ({ t: i * 7 * DAY, v: i % 2 ? 102 : 100 }));
    const semanal = metrics(zigzag, false, undefined, 52).vol!;
    const comoDiaria = metrics(zigzag, false, undefined, 252).vol!;
    expect(comoDiaria / semanal).toBeCloseTo(Math.sqrt(252 / 52), 6);
  });

  it('% do CDI compara com o CDI da mesma janela', () => {
    const ativo = [100, 120].map((v, i) => ({ t: i * 365 * DAY, v }));
    const cdi = [100, 110].map((v, i) => ({ t: i * 365 * DAY, v }));
    expect(metrics(ativo, false, cdi).pctCdi).toBeCloseTo(200, 6);
  });

  it('taxas não ganham volatilidade nem drawdown', () => {
    const m = metrics(growth(30, 0.0005), true);
    expect(m.vol).toBeUndefined();
    expect(m.maxDD).toBeUndefined();
  });
});
