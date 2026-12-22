import { describe, expect, it } from 'vitest';
import { matchAssets } from '../components/compare/ComparePicker';
import { holdingsOf } from '../lib/holdings';
import { completeQuote, fundamentalsSync, isLiquid } from '../services/marketData';
import { companyName } from '../services/portfolioNews';
import type { Quote } from '../types';
import { ALL_ASSETS, BR_STOCKS, getAsset } from './universe';

describe('ações da B3', () => {
  it('estão todas no site, sem código repetido', () => {
    expect(BR_STOCKS.length).toBeGreaterThan(300);
    expect(new Set(ALL_ASSETS.map((a) => a.symbol)).size).toBe(ALL_ASSETS.length);
    expect(matchAssets('sabesp')[0].symbol).toBe('SBSP3');
    expect(matchAssets('taesa').map((a) => a.symbol)).toContain('TAEE11');
  });

  it('não mostram indicador sem fonte', () => {
    for (const s of ['PETR4', 'SBSP3']) {
      const f = fundamentalsSync(getAsset(s)!);
      expect([f.pl, f.roe, f.pvp, f.dy]).toEqual([undefined, undefined, undefined, undefined]);
    }
  });

  it('códigos antigos levam ao atual e a carteira salva é convertida', () => {
    expect(getAsset('elet3')?.symbol).toBe('AXIA3');
    expect(getAsset('EMBR3')?.symbol).toBe('EMBJ3');
    const tx = (symbol: string, side: 'buy' | 'sell', qty: number, price: number, date: string) => ({ id: symbol + date, symbol, side, qty, price, date });
    const h = holdingsOf([tx('ELET3', 'buy', 10, 40, '2025-01-01'), tx('AXIA3', 'sell', 4, 50, '2026-01-01'), tx('JBSS3', 'buy', 100, 30, '2025-01-01')]);
    expect(h.get('AXIA3')).toMatchObject({ qty: 6, cost: 240, realized: 40 });
    expect(h.get('JBSS32')).toMatchObject({ qty: 50, cost: 3000 }); // 2 ações = 1 BDR
    expect(h.has('ELET3')).toBe(false);
  });

  it('ação quase sem negócios fica fora das altas e baixas', () => {
    const q = (volumeFin: number) => ({ volumeFin }) as Quote;
    expect(isLiquid(getAsset('NORD3')!, q(2000))).toBe(false);
    expect(isLiquid(getAsset('SBSP3')!, q(2e8))).toBe(true);
    expect(isLiquid(getAsset('PETR4')!, q(0))).toBe(true);
  });

  it('na data ex, a principal usa o fechamento já sem o provento', () => {
    const day = Date.UTC(2026, 11, 22, 18);
    const q = { price: 40.64, prevClose: 41.57, changePct: -2.24, updatedAt: day } as Quote;
    const full = { prevClose: 40.53, marketCap: 5e11, updatedAt: day } as Quote;
    expect(completeQuote(q, full)).toMatchObject({ prevClose: 40.53, marketCap: 5e11 });
    expect(completeQuote(q, full).changePct).toBeCloseTo(0.27, 1);
    expect(completeQuote(q, { ...full, updatedAt: day - 86400e3 }).changePct).toBe(-2.24); // dado de ontem não vale
  });

  it('o nome usado nas notícias não leva o tipo da ação nem o parêntese', () => {
    expect(companyName(getAsset('AXIA3')!)).toBe('Axia Energia');
    expect(companyName(getAsset('TAEE11')!)).toBe('Taesa');
  });
});
