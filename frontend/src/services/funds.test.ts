import { describe, expect, it } from 'vitest';
import { FUNDS, getFund, registerFunds } from '../data/funds';
import { getAsset } from '../data/universe';
import { demoHistory } from '../data/demo';
import type { Bar } from '../types';
import { fromDTO, fundReturns, queryFunds, returnsOf } from './funds';

const bar = (d: string, close: number): Bar => ({ time: Date.parse(d) / 1000, open: close, high: close, low: close, close, volume: 0 });
const none = { q: '', category: '' as const, risk: '', liquidity: '' };
const symbols = (f: Partial<Parameters<typeof queryFunds>[0]>) => queryFunds({ ...none, ...f }, { key: 'name', dir: 1 }).map((x) => x.f.symbol);

describe('returnsOf', () => {
  it('usa a última cota antes de cada período', () => {
    const r = returnsOf([bar('2024-12-10', 50), bar('2025-12-12', 80), bar('2025-12-31', 100), bar('2026-11-30', 110), bar('2026-12-15', 121)]);
    expect(r.month).toBeCloseTo(10);
    expect(r.year).toBeCloseTo(21);
    expect(r.m12).toBeCloseTo(51.25);
    expect(r.m24).toBeCloseTo(142);
  });
  it('fica vazio sem histórico suficiente', () => {
    const r = returnsOf([bar('2026-11-30', 100), bar('2026-12-15', 101)]);
    expect(r.month).toBeCloseTo(1);
    expect(r.year).toBeUndefined();
    expect(r.m24).toBeUndefined();
    expect(returnsOf([])).toEqual({});
  });
});

describe('catálogo de fundos', () => {
  it('todo fundo existe como ativo e cabe na regra de símbolo do banco', () => {
    for (const f of FUNDS) {
      expect(getAsset(f.symbol)?.cls).toBe('fund');
      expect(f.symbol).toMatch(/^[A-Z0-9.-]{1,20}$/);
    }
  });
  it('não usa CNPJ válido, para não apontar para um fundo real', () => {
    const digit = (n: string) => {
      let w = n.length - 7, s = 0;
      for (const c of n) { s += +c * w; w = w === 2 ? 9 : w - 1; }
      return s % 11 < 2 ? 0 : 11 - (s % 11);
    };
    const valid = (cnpj: string) => {
      const n = cnpj.replace(/\D/g, ''), a = digit(n.slice(0, 12));
      return n.slice(12) === `${a}${digit(n.slice(0, 12) + a)}`;
    };
    expect(valid('00.000.000/0001-91')).toBe(true); // CNPJ público do Banco do Brasil: confere a conta
    for (const f of FUNDS) expect(valid(f.cnpj)).toBe(false);
  });
  it('tem rentabilidade plausível e cotas diárias, sem intradiário', () => {
    expect(fundReturns('FI-LIQDI').m12).toBeGreaterThan(12);
    expect(fundReturns('FI-LIQDI').m12).toBeLessThan(15);
    const h = demoHistory(getAsset('FI-LIQDI')!, '1D');
    expect(h.intraday).toBe(false);
    expect(h.bars.length).toBeGreaterThan(1);
  });
});

describe('queryFunds', () => {
  it('filtra por classe, risco, resgate, nome sem acento e CNPJ', () => {
    expect(symbols({ category: 'cambial' })).toEqual(['FI-DOLAR']);
    expect(symbols({ risk: '5' })).toEqual(['FI-SMALL']);
    expect(symbols({ liquidity: '0' })).toEqual(['FI-LIQDI']);
    expect(symbols({ q: 'inflacao' })).toEqual(['FI-INFLA']);
    expect(symbols({ q: getFund('FI-MACRO')!.cnpj })).toEqual(['FI-MACRO']);
  });
  it('ordena pela coluna pedida', () => {
    const pl = queryFunds(none, { key: 'netWorth', dir: -1 }).map((x) => x.f.netWorth!);
    expect(pl).toEqual([...pl].sort((a, b) => b - a));
  });
});

describe('fundos da CVM', () => {
  const dto = {
    id: '57070106000189', cnpj: '57.070.106/0001-89', name: 'Quarter Precatórios FIC FIF', legalName: 'QUARTER…', kind: 'FIF', category: 'multimercado',
    cvmClass: 'Multimercado', anbima: null, benchmark: null, manager: 'QUARTER', administrator: null, audience: 'profissional', open: true,
    adminFee: null, perfFee: 0, minInvestment: null, redemptionDays: null, netWorth: 1.3e8, holders: 864,
    firstDate: '2024-10-10', lastDate: '2026-12-16', quota: 1.4613, prevQuota: 1.4604, returns: { year: 18.4 }, vol12m: 0.05,
  };
  it('converte a resposta da API e registra o fundo como ativo pelo CNPJ', () => {
    const f = fromDTO(dto);
    expect(f).toMatchObject({ symbol: '57070106000189', live: true, category: 'multimercado', audience: 'profissional', cvm: 'Multimercado', perfFee: 0, quotaDate: '2026-12-16' });
    expect(f.adminFee).toBeUndefined();
    expect(f.anbima).toBeUndefined();
    expect(getAsset('57070106000189')?.name).toBe('Fundo 57.070.106/0001-89'); // provisório até chegar
    registerFunds([f]);
    expect(getAsset('57070106000189')).toMatchObject({ name: 'Quarter Precatórios FIC FIF', cls: 'fund', unit: 'BRL' });
    expect(fundReturns('57070106000189')).toEqual({ year: 18.4 });
    expect(getAsset('123')).toBeUndefined();
  });
});
