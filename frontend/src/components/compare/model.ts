/** Tipos e constantes compartilhados pelos componentes do comparador. */
import type { Asset, DataSource } from '../../types';
import type { Metrics, Point } from '../../lib/compareMetrics';
import { isFundId } from '../../data/funds';

export const MAX_ASSETS = 5;

/** Cores dos ativos; os benchmarks têm cores próprias e linha tracejada. */
export const ASSET_COLORS = ['#4c8dff', '#e9b949', '#c084fc', '#f97316', '#22d3ee'];

export const BENCHMARKS = [
  { symbol: 'CDI', label: 'CDI', color: '#a0a8b6', hint: 'CDI acumulado no período' },
  { symbol: 'IBOV', label: 'Ibovespa', color: '#2dd4bf', hint: 'Índice Bovespa' },
  { symbol: 'IPCA', label: 'IPCA', color: '#f472b6', hint: 'Inflação oficial acumulada (IBGE, mensal)' },
] as const;
export const BENCHMARK_SYMBOLS: readonly string[] = BENCHMARKS.map((b) => b.symbol);
export const DEFAULT_BENCHMARKS = ['CDI', 'IBOV'];

export interface CompareItem {
  symbol: string;
  asset: Asset;
  color: string;
  benchmark: boolean;
}

export type LoadState = 'loading' | 'ready' | 'error';

/** Um item já calculado: curva acumulada no período e indicadores. */
export interface ComputedItem extends CompareItem {
  state: LoadState;
  source?: DataSource;
  cumulative: Point[];
  metrics: Metrics;
}

/** Nome mostrado no comparador: o código do ativo ou, nos fundos da CVM (código = CNPJ), o nome curto. */
export function itemLabel(it: { symbol: string; asset: Asset }, max = 30): string {
  if (!isFundId(it.symbol)) return it.symbol;
  const n = it.asset.name;
  return n.length > max ? n.slice(0, max - 1).trimEnd() + '…' : n;
}
