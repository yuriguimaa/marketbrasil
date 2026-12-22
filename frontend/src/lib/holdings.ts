import { currentTx } from '../data/renamed';
import type { Transaction } from '../services/storage';

export type Holding = { qty: number; cost: number; realized: number };

/**
 * Posição de cada ativo a partir das operações, em ordem de data: quantidade, custo pelo preço
 * médio (com taxas) e lucro já realizado nas vendas. Usado pela Carteira e pelo resumo da Visão Geral.
 */
export function holdingsOf(txs: Transaction[]): Map<string, Holding> {
  const m = new Map<string, Holding>();
  for (const t of txs.map(currentTx).sort((x, y) => x.date.localeCompare(y.date))) {
    const p = m.get(t.symbol) ?? { qty: 0, cost: 0, realized: 0 };
    if (t.side === 'buy') { p.cost += t.qty * t.price + (t.fees ?? 0); p.qty += t.qty; }
    else if (p.qty > 0) {
      const q = Math.min(t.qty, p.qty);
      const avg = p.cost / p.qty;
      p.realized += (t.price - avg) * q - (t.fees ?? 0);
      p.cost -= avg * q; p.qty -= q;
    }
    m.set(t.symbol, p);
  }
  return m;
}
