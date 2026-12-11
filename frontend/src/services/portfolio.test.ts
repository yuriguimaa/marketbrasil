import { describe, expect, it, vi } from 'vitest';

// Banco falso: guarda as linhas e demora para responder, como a rede de verdade.
const db: Record<string, unknown>[] = [];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const table = {
  select: () => table,
  order: () => table,
  range: async () => { const snapshot = [...db]; await wait(30); return { data: snapshot, error: null }; },
  upsert: async (rows: Record<string, unknown>[]) => { await wait(60); db.push(...rows); return { error: null }; },
  delete: () => ({ in: async () => ({ error: null }) }),
};
let authListener: () => void = () => {};
vi.mock('./auth', () => ({
  getClient: async () => ({ from: () => table }),
  getAuth: () => ({ user: { id: 'u1', email: 'teste@example.com' } }),
  onAuth: (l: () => void) => { authListener = l; },
}));
vi.mock('./storage', () => ({
  localPortfolioRepo: { get: () => [], set: () => {}, subscribe: () => () => {} },
}));

describe('carteira na conta', () => {
  it('operação adicionada durante o carregamento não some da tela', async () => {
    const { portfolioRepo } = await import('./portfolio');
    authListener(); // login: começa a carregar
    portfolioRepo.set([{ id: 't1', symbol: 'PETR4', side: 'buy', qty: 10, price: 30, fees: 0, date: '2026-12-01', source: 'manual' }]);
    await wait(250);
    expect(portfolioRepo.get().map((t) => t.id)).toEqual(['t1']);
  });
});
