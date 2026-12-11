import { describe, expect, it } from 'vitest';
import type { Bar } from '../types';
import { cleanTicker, toISODate, toNum } from './b3import';
import { rsi, sma } from './indicators';

const bars = (closes: number[]): Bar[] => closes.map((c, i) => ({ time: i, open: c, high: c, low: c, close: c, volume: 0 }));

describe('importação da B3', () => {
  it('lê valores em formato brasileiro', () => {
    expect(toNum('R$ 1.234,56')).toBeCloseTo(1234.56, 6);
    expect(toNum('1234,5')).toBeCloseTo(1234.5, 6);
    expect(toNum(42)).toBe(42);
    expect(toNum('-')).toBeNaN();
  });

  it('lê datas em dd/mm/aaaa, ISO e número de série do Excel', () => {
    expect(toISODate('05/03/2026')).toBe('2026-03-05');
    expect(toISODate('2026-03-05T10:00:00')).toBe('2026-03-05');
    expect(toISODate(46086)).toBe('2026-03-05');
    expect(toISODate('ontem')).toBeNull();
  });

  it('ticker do fracionário vira o ticker normal', () => {
    expect(cleanTicker('petr4f')).toBe('PETR4');
    expect(cleanTicker('TAEE11F')).toBe('TAEE11');
    expect(cleanTicker('BOVA11')).toBe('BOVA11');
  });
});

describe('indicadores técnicos', () => {
  it('média móvel simples', () => {
    expect(sma(bars([1, 2, 3, 4, 5]), 3).map((p) => p.value)).toEqual([2, 3, 4]);
  });

  it('IFR fica em 100 só com altas e em 0 só com quedas', () => {
    const up = rsi(bars(Array.from({ length: 30 }, (_, i) => 10 + i)));
    const down = rsi(bars(Array.from({ length: 30 }, (_, i) => 50 - i)));
    expect(up[up.length - 1].value).toBe(100);
    expect(down[down.length - 1].value).toBeCloseTo(0, 6);
  });
});
