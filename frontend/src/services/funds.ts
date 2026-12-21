/**
 * Camada de dados dos fundos. Com o backend ligado ao banco, os fundos são os da CVM (milhares,
 * consultados aos poucos pela API); sem ele, os oito fundos de exemplo de data/funds.ts.
 */
import { useEffect } from 'react';
import { BR_FUNDS, FUNDS, getFund, isFundId, registerFunds, touchFunds, useFundRegistry } from '../data/funds';
import { api, type FundDTO } from './api';
import { fundsAvailable } from './marketData';
import { demoDaily } from '../data/demo';
import type { Bar, DataSource, FundAudience, FundCategory, FundInfo, FundReturns } from '../types';

export interface FundSource {
  source: DataSource;
  list(): FundInfo[];
  /** Cotas diárias, da mais antiga para a mais nova. */
  daily(symbol: string): Bar[];
}

const demoSource: FundSource = {
  source: 'demo',
  list: () => FUNDS,
  daily: (symbol) => { const a = BR_FUNDS.find((x) => x.symbol === symbol); return a ? demoDaily(a) : []; },
};

export const fundSource: FundSource = demoSource;

/**
 * Rentabilidade acumulada. Mês e ano partem da última cota do período anterior; 12M e 24M,
 * da cota de um e dois anos antes. Sem histórico suficiente, o campo fica vazio.
 */
export function returnsOf(bars: Bar[]): FundReturns {
  const last = bars[bars.length - 1];
  if (!last) return {};
  const d = new Date(last.time * 1000);
  const [y, m, day] = [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()];
  const since = (limit: number) => {
    let ref: Bar | undefined;
    for (const b of bars) { if (b.time * 1000 > limit) break; ref = b; }
    return ref ? (last.close / ref.close - 1) * 100 : undefined;
  };
  return {
    month: since(Date.UTC(y, m, 1) - 1),
    year: since(Date.UTC(y, 0, 1) - 1),
    m12: since(Date.UTC(y - 1, m, day)),
    m24: since(Date.UTC(y - 2, m, day)),
  };
}

const cache = new Map<string, { key: number; r: FundReturns }>();
export function fundReturns(symbol: string): FundReturns {
  const real = getFund(symbol);
  if (real?.live) return real.returns ?? {};
  const bars = fundSource.daily(symbol);
  const key = bars[bars.length - 1]?.time ?? 0;
  const hit = cache.get(symbol);
  if (hit?.key === key) return hit.r;
  const r = returnsOf(bars);
  cache.set(symbol, { key, r });
  return r;
}

export type FundSortKey = 'name' | 'risk' | 'xpRisk' | 'adminFee' | 'perfFee' | 'minInvestment' | 'redemptionDays' | 'netWorth' | 'holders' | keyof FundReturns;
export interface FundSort { key: FundSortKey; dir: 1 | -1 }
/** risk só existe nos fundos de exemplo; audience, só nos da CVM. */
export interface FundFilters { q: string; category: FundCategory | ''; risk: string; liquidity: string; audience?: FundAudience | ''; xp?: boolean }
export interface FundRow { f: FundInfo; r: FundReturns }

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const digits = (s: string) => s.replace(/\D/g, '');

export function queryFunds({ q, category, risk, liquidity }: FundFilters, sort: FundSort): FundRow[] {
  const t = plain(q.trim()), n = digits(q);
  // só procura no CNPJ quando a busca inteira parece um número
  const byCnpj = n.length >= 3 && /^[\d./-]+$/.test(q.trim());
  const value = ({ f, r }: FundRow) => {
    switch (sort.key) {
      case 'month': case 'year': case 'm12': case 'm24': return r[sort.key];
      case 'xpRisk': return f.xp?.risk;
      default: return f[sort.key];
    }
  };
  return fundSource.list()
    .filter((f) => (!category || f.category === category)
      && (!risk || f.risk === +risk)
      && (!liquidity || (f.redemptionDays ?? Infinity) <= +liquidity)
      && (!t || plain(`${f.symbol} ${f.legalName} ${f.name} ${f.anbima}`).includes(t) || (byCnpj && digits(f.cnpj).includes(n))))
    .map((f) => ({ f, r: fundReturns(f.symbol) }))
    .sort((a, b) => {
      const x = value(a), y = value(b);
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y)) * sort.dir;
    });
}

// ---------- fundos da CVM pelo backend ----------

const CATEGORIES: FundCategory[] = ['renda-fixa', 'multimercado', 'acoes', 'cambial', 'fidc', 'fii', 'fip', 'fiagro', 'outros'];
const AUDIENCES: FundAudience[] = ['geral', 'qualificado', 'profissional'];
const opt = <T>(v: T | null | undefined) => (v == null ? undefined : v);

export function fromDTO(d: FundDTO): FundInfo {
  return {
    symbol: d.id, name: d.xp?.name || d.name, legalName: d.legalName, cnpj: d.cnpj, live: true,
    category: CATEGORIES.includes(d.category as FundCategory) ? d.category as FundCategory : 'outros',
    cvm: d.cvmClass ?? d.kind, anbima: opt(d.anbima), benchmark: opt(d.benchmark), manager: opt(d.manager), administrator: opt(d.administrator),
    audience: AUDIENCES.includes(d.audience as FundAudience) ? d.audience as FundAudience : undefined, open: opt(d.open),
    adminFee: opt(d.adminFee), perfFee: opt(d.perfFee), minInvestment: opt(d.minInvestment), redemptionDays: opt(d.redemptionDays),
    netWorth: opt(d.netWorth), holders: opt(d.holders), quota: opt(d.quota), prevQuota: opt(d.prevQuota), quotaDate: opt(d.lastDate),
    firstDate: opt(d.firstDate), returns: d.returns, vol12m: opt(d.vol12m),
    xp: d.xp ? { name: d.xp.name, risk: opt(d.xp.risk), minInvestment: opt(d.xp.minInvestment), quotation: opt(d.xp.quotation), settlement: opt(d.xp.settlement) } : undefined,
  };
}

export interface FundPage { rows: FundRow[]; total: number; counts: Partial<Record<FundCategory, number>>; updatedAt?: string; xpTotal?: number; source: DataSource }
export const FUND_PAGE = 50;

/**
 * Uma página da lista. Com fundos da CVM, busca, filtros e ordem rodam no banco; sem eles, nos
 * fundos de exemplo, aqui mesmo.
 */
export async function searchFunds(filters: FundFilters, sort: FundSort, offset = 0): Promise<FundPage> {
  if (!(await fundsAvailable())) {
    const all = queryFunds(filters, sort);
    const counts: Partial<Record<FundCategory, number>> = {};
    for (const f of FUNDS) counts[f.category] = (counts[f.category] ?? 0) + 1;
    return { rows: all.slice(offset, offset + FUND_PAGE), total: all.length, counts, source: 'demo' };
  }
  const p = new URLSearchParams({ sort: sort.key === 'risk' ? 'netWorth' : sort.key, dir: String(sort.dir), offset: String(offset), limit: String(FUND_PAGE) });
  if (filters.q.trim()) p.set('q', filters.q.trim().slice(0, 80));
  if (filters.category) p.set('category', filters.category);
  if (filters.audience) p.set('audience', filters.audience);
  if (filters.liquidity) p.set('maxRedemption', filters.liquidity);
  if (filters.xp) p.set('xp', '1');
  const res = await api.funds(p);
  if (!res) throw new Error('Não foi possível carregar os fundos agora.');
  const infos = res.rows.map(fromDTO);
  registerFunds(infos);
  return { rows: infos.map((f) => ({ f, r: f.returns ?? {} })), total: res.total, counts: res.counts, updatedAt: res.updatedAt ?? undefined, xpTotal: res.xpTotal, source: 'live' };
}

const missing = new Set<string>();
const inflight = new Map<string, Promise<void>>();

/** Carrega os dados dos fundos da CVM que ainda não estão registrados (links, comparador, carteira). */
export async function ensureFunds(symbols: string[]): Promise<void> {
  const ids = symbols.filter((s) => isFundId(s) && !getFund(s) && !missing.has(s));
  const wait = ids.filter((s) => inflight.has(s)).map((s) => inflight.get(s)!);
  const todo = ids.filter((s) => !inflight.has(s));
  if (todo.length) {
    const p = (async () => {
      if (!(await fundsAvailable())) { todo.forEach((s) => missing.add(s)); touchFunds(); return; }
      const res = await api.fundsLookup(todo);
      if (!res) return; // falha de rede: tenta de novo na próxima chamada
      registerFunds(res.rows.map(fromDTO));
      const gone = todo.filter((s) => !getFund(s));
      gone.forEach((s) => missing.add(s));
      if (gone.length) touchFunds();
    })().finally(() => todo.forEach((s) => inflight.delete(s)));
    todo.forEach((s) => inflight.set(s, p));
    wait.push(p);
  }
  await Promise.all(wait);
}

/** Fundo pedido e não encontrado no backend (encerrado, CNPJ errado ou banco desligado). */
export const fundMissing = (symbol: string) => missing.has(symbol);

/** Garante os dados dos fundos da lista e re-renderiza quando chegam. */
export function useEnsureFunds(symbols: string[]) {
  const key = symbols.filter(isFundId).join(',');
  useEffect(() => { if (key) void ensureFunds(key.split(',')); }, [key]);
  return useFundRegistry();
}

/** Busca rápida de fundos da CVM por nome, gestora ou CNPJ (campo de busca de ativos). */
export async function findFunds(q: string, limit = 8, opts: { withoutQuota?: boolean } = {}): Promise<FundInfo[]> {
  if (q.trim().length < 3 || !(await fundsAvailable())) return [];
  // por padrão, só fundos com cota diária (a carteira precisa de preço); a busca do topo pede todos
  const p = new URLSearchParams({ q: q.trim().slice(0, 80), limit: String(limit), sort: 'netWorth', dir: '-1' });
  if (!opts.withoutQuota) p.set('quota', '1');
  const res = await api.funds(p);
  const infos = res?.rows.map(fromDTO) ?? [];
  registerFunds(infos);
  return infos;
}
