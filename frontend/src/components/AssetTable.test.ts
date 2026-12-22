import { describe, expect, it } from 'vitest';
import { sameValues } from './AssetTable';

describe('linha da tabela', () => {
  it('só muda quando muda um valor, não quando chega outro objeto igual', () => {
    expect(sameValues({ price: 10, updatedAt: 1 }, { price: 10, updatedAt: 2 })).toBe(true);
    expect(sameValues({ price: 10 }, { price: 10.01 })).toBe(false);
    expect(sameValues({ price: 10 }, { price: 10, marketCap: 5 })).toBe(false);
    expect(sameValues(undefined, { price: 10 })).toBe(false);
    expect(sameValues(undefined, undefined)).toBe(true);
  });
});
