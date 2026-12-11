import { describe, expect, it } from 'vitest';
import { lastRateChange } from './rates';

const bar = (time: number, close: number) => ({ time, close });

describe('lastRateChange', () => {
  it('acha o último corte, mesmo com dias iguais depois dele', () => {
    expect(lastRateChange([bar(1, 15), bar(2, 15), bar(3, 14.75), bar(4, 14.75), bar(5, 14.5), bar(6, 14.5)]))
      .toEqual({ delta: -0.25, time: 5 });
  });
  it('ignora ruído de arredondamento', () => {
    expect(lastRateChange([bar(1, 13.65), bar(2, 13.651), bar(3, 13.65)])).toBeNull();
  });
  it('sem histórico suficiente não há mudança', () => {
    expect(lastRateChange([bar(1, 10)])).toBeNull();
    expect(lastRateChange([])).toBeNull();
  });
});
