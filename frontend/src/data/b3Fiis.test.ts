import { describe, expect, it } from 'vitest';
import { B3_FIIS } from '../../../backend/src/b3-fiis';
import { fundamentalsSync, isLiquid } from '../services/marketData';
import type { Quote } from '../types';
import { B3_FII_LIST } from './b3Fiis';
import { ALL_ASSETS, BR_FIIS, BR_MAIN_FIIS, getAsset } from './universe';

describe('FIIs da B3', () => {
  it('estão todos no site, sem código repetido, e o backend conhece os mesmos', () => {
    expect(BR_FIIS.length).toBe(B3_FII_LIST.length);
    expect(B3_FII_LIST.map((r) => r[0])).toEqual([...B3_FIIS]);
    expect(BR_MAIN_FIIS.every((a) => B3_FIIS.includes(a.symbol))).toBe(true);
    expect(new Set(ALL_ASSETS.map((a) => a.symbol)).size).toBe(ALL_ASSETS.length);
    expect(getAsset('knip11')).toMatchObject({ cls: 'fii', sector: 'Papel', realOnly: true });
  });

  it('não mostram indicador sem fonte', () => {
    for (const s of ['HGLG11', 'KNIP11']) expect([fundamentalsSync(getAsset(s)!).pvp, fundamentalsSync(getAsset(s)!).dy]).toEqual([undefined, undefined]);
  });

  it('FII quase sem negócios fica fora das altas e baixas', () => {
    const q = (volumeFin: number) => ({ volumeFin }) as Quote;
    expect(isLiquid(getAsset('GRAV11')!, q(1000))).toBe(false);
    expect(isLiquid(getAsset('KNIP11')!, q(9e6))).toBe(true);
  });
});
