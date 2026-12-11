import { describe, expect, it } from 'vitest';
import { rebase } from './PerformanceChart';

describe('rebase do zoom', () => {
  it('passa a medir a rentabilidade desde o início do trecho', () => {
    // subiu 10%, depois mais 10% sobre isso: no trecho a partir do 2º ponto, rendeu 10%
    const pts = [{ t: 0, v: 0 }, { t: 1, v: 10 }, { t: 2, v: 21 }];
    const r = rebase(pts, 1);
    expect(r[1].v).toBeCloseTo(0, 9);
    expect(r[2].v).toBeCloseTo(10, 9);
  });

  it('usa o último valor antes do início quando a data cai entre pontos (IPCA mensal)', () => {
    const pts = [{ t: 0, v: 0 }, { t: 30, v: 1 }];
    expect(rebase(pts, 15)[1].v).toBeCloseTo(1, 9);
  });
});
