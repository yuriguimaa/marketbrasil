/**
 * Camada de dados dos fundos. As telas só usam o que está aqui: para ligar uma fonte real
 * (ex.: cadastro e informe diário da CVM pelo backend), troque `fundSource`.
 */
import { BR_FUNDS, FUNDS } from '../data/funds';
import { demoDaily } from '../data/demo';
import type { Bar, DataSource, FundCategory, FundInfo, FundReturns } from '../types';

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
  const bars = fundSource.daily(symbol);
  const key = bars[bars.length - 1]?.time ?? 0;
  const hit = cache.get(symbol);
  if (hit?.key === key) return hit.r;
  const r = returnsOf(bars);
  cache.set(symbol, { key, r });
  return r;
}

export type FundSortKey = 'name' | 'risk' | 'adminFee' | 'perfFee' | 'minInvestment' | 'redemptionDays' | 'netWorth' | 'holders' | keyof FundReturns;
export interface FundSort { key: FundSortKey; dir: 1 | -1 }
export interface FundFilters { q: string; category: FundCategory | ''; risk: string; liquidity: string }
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
      default: return f[sort.key];
    }
  };
  return fundSource.list()
    .filter((f) => (!category || f.category === category)
      && (!risk || f.risk === +risk)
      && (!liquidity || f.redemptionDays <= +liquidity)
      && (!t || plain(`${f.symbol} ${f.legalName} ${f.name} ${f.anbima}`).includes(t) || (byCnpj && digits(f.cnpj).includes(n))))
    .map((f) => ({ f, r: fundReturns(f.symbol) }))
    .sort((a, b) => {
      const x = value(a), y = value(b);
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y)) * sort.dir;
    });
}
