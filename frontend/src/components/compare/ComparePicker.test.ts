import { describe, expect, it } from 'vitest';
import { matchAssets } from './ComparePicker';

describe('busca de ativos do comparador', () => {
  it('traz primeiro quem começa pelo texto e deixa os fundos para o backend', () => {
    expect(matchAssets('petr4')[0].symbol).toBe('PETR4');
    expect(matchAssets('').some((a) => a.cls === 'fund')).toBe(false);
    expect(matchAssets('xyzxyz')).toEqual([]);
  });

  it('encontra os ETFs da B3 pelo código, pelo nome sem acento e pela categoria', () => {
    expect(matchAssets('lfts11')[0].symbol).toBe('LFTS11');
    expect(matchAssets('debentures').map((a) => a.symbol)).toContain('DEBB11');
    expect(matchAssets('etf renda fixa').length).toBeGreaterThan(50);
    expect(matchAssets('').filter((a) => a.cls === 'etf' && a.market === 'BR').length).toBeGreaterThan(200);
    expect(new Set(matchAssets('').map((a) => a.symbol)).size).toBe(matchAssets('').length);
  });
});
