import { describe, expect, it } from 'vitest';
import { compareFixedIncome, irRate, projectCompound, repoCrossover, simulateRepo } from './invest';

describe('projectCompound', () => {
  it('reproduz a projeção de 30 anos com aporte mensal', () => {
    const p = projectCompound({ initial: 15000, monthly: 400, rateMonthPct: 0.95, months: 360 });
    expect(p.invested).toBe(159000);
    expect(p.final).toBeCloseTo(1675615.31, 0);
    expect(p.interest).toBeCloseTo(p.final - 159000, 6);
  });

  it('aplica aportes e resgates só na linha com eventos', () => {
    const p = projectCompound({
      initial: 1000, monthly: 0, rateMonthPct: 0, months: 3,
      events: [{ id: 1, kind: 'aporte', month: 1, amount: 500, desc: '' }, { id: 2, kind: 'resgate', month: 2, amount: 2000, desc: '' }],
    });
    expect(p.points.map((x) => x.withEvents)).toEqual([1000, 1500, 0, 0]);
    expect(p.points[3].base).toBe(1000);
    expect(p.invested).toBe(1500);
  });
});

describe('irRate', () => {
  it('segue a tabela regressiva', () => {
    expect([90, 180, 181, 360, 390, 720, 721].map(irRate)).toEqual([22.5, 22.5, 20, 20, 17.5, 17.5, 15]);
  });
});

describe('simulateRepo', () => {
  const rows = simulateRepo({ amount: 1_000_000, selicPct: 13.65, days: 15, repoPctCdi: 60, cdbPctCdi: 100, accountPctCdi: 10 });
  it('bate com a tabela de referência', () => {
    expect(rows[0].repo).toBeCloseTo(234.54, 0);
    expect(rows[0].cdb).toBeCloseTo(15.64, 0);
    expect(rows[14].repo).toBeCloseTo(3525.55, 0);
    expect(rows[14].cdb).toBeCloseTo(2942.11, 0);
  });
  it('acha o cruzamento com o CDB quando ele existe', () => {
    expect(repoCrossover(rows)).toBeNull();
    expect(repoCrossover(simulateRepo({ amount: 1_000_000, selicPct: 13.65, days: 30, repoPctCdi: 60, cdbPctCdi: 100, accountPctCdi: 10 }))).toBeGreaterThan(15);
  });
});

describe('compareFixedIncome', () => {
  it('bate com o comparador de referência', () => {
    const { days, irPct, results } = compareFixedIncome(50000, 14.9, 5.8, 13, [
      { id: 'pos', name: 'Pós', kind: 'pos', exempt: false, rate: 100 },
      { id: 'lci', name: 'LCI', kind: 'pos', exempt: true, rate: 86 },
      { id: 'ipca', name: 'IPCA+', kind: 'ipca', exempt: false, rate: 6.2 },
    ]);
    expect(days).toBe(390);
    expect(irPct).toBe(17.5);
    expect(results[0].gross).toBeCloseTo(58118.81, 0);
    expect(results[0].final).toBeCloseTo(56698.02, 0);
    expect(results[0].vsReference).toBeCloseTo(0, 6);
    expect(results[1].final).toBeCloseTo(56976.61, 0);
    expect(results[2].annual).toBeCloseTo(12.36, 2);
  });
});
