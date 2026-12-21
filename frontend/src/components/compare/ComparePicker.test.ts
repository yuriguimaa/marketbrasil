import { describe, expect, it } from 'vitest';
import { matchAssets } from './ComparePicker';

describe('busca de ativos do comparador', () => {
  it('traz primeiro quem começa pelo texto e deixa os fundos para o backend', () => {
    expect(matchAssets('petr4')[0].symbol).toBe('PETR4');
    expect(matchAssets('').some((a) => a.cls === 'fund')).toBe(false);
    expect(matchAssets('xyzxyz')).toEqual([]);
  });
});
