import { useMemo } from 'react';
import { getAsset } from '../data/universe';
import { holdingsOf } from '../lib/holdings';
import type { Asset } from '../types';
import { portfolioRepo, usePortfolioStatus } from './portfolio';
import { useRepo, type Transaction } from './storage';

/** Ativos com posição aberta (quem já vendeu tudo não conta). */
export const heldAssets = (txs: Transaction[]): Asset[] =>
  [...holdingsOf(txs)].flatMap(([symbol, h]) => { const a = getAsset(symbol); return a && h.qty > 1e-12 ? [a] : []; });

/** Carteira da conta ou deste navegador. */
export function useHeldAssets() {
  const [txs, setTxs] = useRepo(portfolioRepo);
  const { loading, error } = usePortfolioStatus();
  const assets = useMemo(() => heldAssets(txs), [txs]);
  return { assets, txs, setTxs, loading, error };
}
