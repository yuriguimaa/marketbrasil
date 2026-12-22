/** Códigos trocados na B3: carteiras, watchlists e links antigos continuam funcionando. */
export const RENAMED: Record<string, string> = { ELET3: 'AXIA3', EMBR3: 'EMBJ3', JBSS3: 'JBSS32' };
export const currentSymbol = (s: string) => RENAMED[s] ?? s;

/** Quantas unidades antigas viraram uma nova (o padrão é 1). JBS, junho de 2025: 2 ações = 1 BDR. */
const RATIO: Record<string, number> = { JBSS3: 2 };

/** Operação antiga no código de hoje, com quantidade e preço na escala nova. O valor total não muda. */
export function currentTx<T extends { symbol: string; qty: number; price: number }>(t: T): T {
  const symbol = currentSymbol(t.symbol);
  if (symbol === t.symbol) return t;
  const n = RATIO[t.symbol] ?? 1;
  return { ...t, symbol, qty: t.qty / n, price: t.price * n };
}
