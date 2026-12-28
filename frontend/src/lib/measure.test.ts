import { describe, expect, it } from 'vitest';
import { returnBetween, spanLabel } from './measure';

const at = (s: string) => Date.parse(s + 'Z') / 1000;

describe('período marcado no gráfico', () => {
  it('mostra só o horário quando o período cabe em um dia', () => {
    expect(spanLabel(at('2026-12-28T13:40:00'), at('2026-12-28T16:40:00'), true)).toBe('13:40 – 16:40');
  });
  it('mostra data e hora quando passa de um dia', () => {
    expect(spanLabel(at('2026-12-24T08:00:00'), at('2026-12-28T12:00:00'), true)).toBe('24/12 08:00 – 28/12 12:00');
  });
  it('mostra só datas no gráfico diário', () => {
    expect(spanLabel(at('2026-01-02T00:00:00'), at('2026-12-28T00:00:00'), false)).toBe('02/01/2026 – 28/12/2026');
  });
  it('calcula o rendimento do trecho, e não a diferença entre os acumulados', () => {
    expect(returnBetween(100, 150)).toBeCloseTo(25);
    expect(returnBetween(25, 0)).toBeCloseTo(-20);
  });
});
