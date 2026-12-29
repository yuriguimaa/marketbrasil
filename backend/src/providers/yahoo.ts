import { cached, getJSON } from '../cache.js';
import { B3_BOND_ETFS, B3_ETFS } from '../b3-etfs.js';
import { B3_FIIS } from '../b3-fiis.js';
import { B3_STOCKS } from '../b3-stocks.js';
import { B3_SYMBOLS, US_SYMBOLS } from '../symbols.js';
import type { Bar, History, Period, Provider, Quotes } from '../types.js';

interface ChartResult {
  meta?: { regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number; regularMarketDayHigh?: number; regularMarketDayLow?: number; regularMarketVolume?: number; regularMarketTime?: number };
  timestamp?: number[];
  events?: { splits?: Record<string, { date: number; numerator: number; denominator: number }>; dividends?: Record<string, { date: number; amount: number }> };
  indicators?: { quote?: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }[] };
}

/**
 * Yahoo Finance (API NÃO oficial, sem chave): índices (BR e EUA) e ativos da B3
 * (ações, FIIs, ETFs e BDRs). Com BRAPI_TOKEN configurado, a brapi (oficial)
 * tem prioridade nas cotações da B3. Pode mudar ou bloquear sem aviso;
 * desative com YAHOO_ENABLED=0 no .env.
 */
const MAP: Record<string, string> = {
  IBOV: '^BVSP', IFIX: 'IFIX.SA', SMLL: 'SMLL.SA', IDIV: 'IDIV.SA',
  SPX: '^GSPC', NDX: '^NDX', DJI: '^DJI', RUT: '^RUT', VIX: '^VIX',
  ...Object.fromEntries([...B3_SYMBOLS, ...B3_ETFS, ...B3_FIIS, ...B3_STOCKS].map((s) => [s, s + '.SA'])),
  // reserva quando Finnhub/AwesomeAPI não respondem (ex.: bloqueio de IPs de nuvem)
  ...Object.fromEntries([...US_SYMBOLS].map((s) => [s, s])),
  USDBRL: 'BRL=X',
  ...Object.fromEntries(['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'DOT'].map((s) => [s, s + '-USD'])),
  // códigos antigos na B3: seguem valendo para carteiras e links salvos
  EMBR3: 'EMBJ3.SA', ELET3: 'AXIA3.SA', JBSS3: 'JBSS32.SA',
};
/** Índices em que o Yahoo só tem dados intradiários: as velas diárias/semanais são montadas a partir das horárias. */
const HOURLY_ONLY = new Set(['IFIX', 'SMLL', 'IDIV']);
const BRT = -3 * 3600;
/** Agrupa velas em dias (fuso de Brasília) ou semanas. */
function aggregate(bars: Bar[], unit: 'day' | 'week'): Bar[] {
  const out: (Bar & { key: number })[] = [];
  for (const b of bars) {
    const d = Math.floor((b.time + BRT) / 86400);
    const key = unit === 'week' ? d - ((d + 3) % 7) : d; // semana começando na segunda-feira
    const last = out[out.length - 1];
    if (last && last.key === key) {
      last.high = Math.max(last.high, b.high); last.low = Math.min(last.low, b.low); last.close = b.close; last.volume += b.volume;
    } else out.push({ key, time: key * 86400 - BRT, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume });
  }
  return out.map(({ key, ...b }) => b);
}
const CRYPTO = new Set(['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'DOT']);
const BR = new Set(['IBOV', 'IFIX', 'SMLL', 'IDIV', 'EMBR3', 'ELET3', 'JBSS3', ...B3_SYMBOLS, ...B3_ETFS, ...B3_FIIS, ...B3_STOCKS]);
const INDEX = new Set(['IBOV', 'IFIX', 'SMLL', 'IDIV', 'SPX', 'NDX', 'DJI', 'RUT', 'VIX']);

/** Executa no máximo `n` tarefas ao mesmo tempo. */
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out = new Array<PromiseSettledResult<R>>(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; try { out[k] = { status: 'fulfilled', value: await fn(items[k]) }; } catch (e) { out[k] = { status: 'rejected', reason: e }; } }
  }));
  return out;
}
const BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const enabled = () => process.env.YAHOO_ENABLED !== '0';
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; MarketBrasil/0.1)' };

const chart = (sym: string, range: string, interval: string, ttl: number): Promise<ChartResult> =>
  cached<{ chart?: { result?: ChartResult[]; error?: { description?: string } } }>(`yh:${sym}:${range}:${interval}`, ttl, () =>
    getJSON(`${BASE}${encodeURIComponent(MAP[sym])}?range=${range}&interval=${interval}&includePrePost=false&events=split%2Cdiv`, { headers: HEADERS }))
    .then((j) => {
      const r = j?.chart?.result?.[0];
      if (!r) throw new Error(j?.chart?.error?.description ?? 'resposta vazia');
      return r;
    });

const ETF = new Set(B3_ETFS);
const STOCK = new Set([...B3_STOCKS, ...B3_FIIS]);

/**
 * Conserta o histórico de ETFs e ações da B3, que o Yahoo às vezes entrega com defeito:
 * - desdobramento registrado mas não aplicado aos preços antigos: divide os preços anteriores pela proporção;
 * - salto impossível entre duas velas (preço antigo em outra escala): descarta o que vem antes dele.
 */
export function repairBars(input: Bar[], splits: { date: number; numerator: number; denominator: number }[], bond: boolean, monthly = false, dropJumps = true): Bar[] {
  const bars = input.map((b) => ({ ...b }));
  for (const s of splits) {
    const ratio = s.numerator / s.denominator;
    if (!(ratio > 0) || ratio === 1) continue;
    // o salto fica na vela do desdobramento ou ao lado dela
    const at = bars.findIndex((b) => b.time >= s.date - 86400);
    for (let i = Math.max(1, at - 1); at >= 0 && i < Math.min(bars.length, at + 4); i++) {
      if (Math.abs(Math.log((bars[i - 1].close / bars[i].close) / ratio)) > 0.25) continue;
      for (const b of bars.slice(0, i)) { b.open /= ratio; b.high /= ratio; b.low /= ratio; b.close /= ratio; b.volume *= ratio; }
      // vela semanal ou mensal que mistura os dois preços
      const b = bars[i];
      if (Math.abs(Math.log(b.open / b.close / ratio)) < 0.25) { b.open /= ratio; b.high = Math.max(b.open, b.close); b.low = Math.min(b.low, b.open, b.close); }
      break;
    }
  }
  if (!dropJumps) return bars;
  const [up, down] = bond ? (monthly ? [1.25, 0.8] : [1.12, 0.88]) : [2.5, 0.3];
  let from = 0;
  for (let i = 1; i < bars.length; i++) { const r = bars[i].close / bars[i - 1].close; if (r > up || r < down) from = i; }
  return bars.slice(from);
}

function toBars(r: ChartResult): Bar[] {
  const t = r.timestamp ?? [];
  const q = r.indicators?.quote?.[0] ?? {};
  const bars: Bar[] = [];
  for (let i = 0; i < t.length; i++) {
    const [o, h, l, c] = [q.open?.[i], q.high?.[i], q.low?.[i], q.close?.[i]];
    if (o == null || h == null || l == null || c == null || ![o, h, l, c].every(Number.isFinite)) continue;
    bars.push({ time: t[i], open: o, high: Math.max(h, o, c), low: Math.min(l, o, c), close: c, volume: q.volume?.[i] ?? 0 });
  }
  return bars;
}

export const yahoo: Provider = {
  id: 'yahoo', name: 'Yahoo Finance (não oficial)', scope: 'Índices (Ibovespa, IFIX, S&P 500, Nasdaq…) e B3: ações, FIIs, ETFs e BDRs',
  enabled,
  note: 'Sem chave. API não oficial: pode mudar sem aviso. Desative com YAHOO_ENABLED=0.',
  supports: (s: string) => enabled() && s in MAP,

  async quotes(symbols: string[]): Promise<Quotes> {
    if (!enabled()) return {};
    const list = symbols.filter((s) => s in MAP);
    const res = await pool(list, 6, (s) => chart(s, '1d', '5m', 60_000));
    const out: Quotes = {};
    res.forEach((r, i) => {
      if (r.status !== 'fulfilled') return;
      const sym = list[i];
      const m = r.value.meta ?? {};
      // antes da abertura o Yahoo manda máxima e mínima zeradas: valem as da série do último pregão
      const price = m.regularMarketPrice;
      const prev = m.chartPreviousClose ?? m.previousClose;
      if (price == null || prev == null || !isFinite(price) || !isFinite(prev)) return;
      const closes = (r.value.indicators?.quote?.[0]?.close ?? []).filter((v): v is number => v != null);
      const opens = (r.value.indicators?.quote?.[0]?.open ?? []).filter((v): v is number => v != null);
      out[sym] = {
        symbol: sym, price, prevClose: prev, change: price - prev, changePct: ((price - prev) / prev) * 100,
        open: opens[0] ?? prev, high: m.regularMarketDayHigh || Math.max(price, ...closes), low: m.regularMarketDayLow || Math.min(price, ...closes),
        volume: m.regularMarketVolume ?? 0, volumeFin: INDEX.has(sym) ? 0 : CRYPTO.has(sym) ? (m.regularMarketVolume ?? 0) : (m.regularMarketVolume ?? 0) * price,
        updatedAt: (m.regularMarketTime ?? Date.now() / 1000) * 1000,
        source: BR.has(sym) ? 'delayed' : 'live', delayMin: BR.has(sym) ? 15 : undefined, provider: 'Yahoo Finance',
        ...(sym === 'USDBRL' ? { volume: 0, volumeFin: 0 } : {}),
        spark: closes.length > 1 ? [prev, ...closes] : undefined,
      };
    });
    return out;
  },

  async history(symbol: string, period: Period): Promise<History | null> {
    if (!(symbol in MAP) || !enabled()) return null;
    const intraday = period === '1D' || period === '1S';
    const hourly = HOURLY_ONLY.has(symbol) && !intraday;
    const [range, interval] = hourly
      ? ({ '1M': ['1mo', '1h'], '3M': ['3mo', '1h'], '6M': ['6mo', '1h'], '1A': ['1y', '1h'], '5A': ['2y', '1h'], MAX: ['2y', '1h'] } as Partial<Record<Period, [string, string]>>)[period] ?? ['1mo', '1h']
      : ({
        '1D': ['1d', '5m'], '1S': ['5d', '30m'], '1M': ['1mo', '1d'], '3M': ['3mo', '1d'],
        '6M': ['6mo', '1d'], '1A': ['1y', '1d'], '5A': ['5y', '1wk'], MAX: ['max', '1mo'],
      } as Record<Period, [string, string]>)[period];
    const r = await chart(symbol, range, interval, period === '1D' ? 60_000 : 15 * 60_000);
    let bars = toBars(r);
    if (ETF.has(symbol) && !intraday) bars = repairBars(bars, Object.values(r.events?.splits ?? {}), B3_BOND_ETFS.has(symbol), interval === '1mo');
    // em um mês (ou semana) uma ação ou FII pode mesmo multiplicar de preço: nas velas longas só o desdobramento é corrigido
    if (STOCK.has(symbol) && !intraday) bars = repairBars(bars, Object.values(r.events?.splits ?? {}), false, false, interval === '1d');
    if (hourly) bars = aggregate(bars, period === '5A' || period === 'MAX' ? 'week' : 'day');
    return { bars, intraday, source: BR.has(symbol) ? 'delayed' : 'live' };
  },
};

/**
 * Cotação e histórico diário de 1 ano de muitos ativos da B3 (uma consulta por ativo serve para os dois).
 * Quem falhar ou nunca negociou fica de fora.
 */
export async function yearly(symbols: readonly string[]): Promise<Record<string, Yearly>> {
  if (!enabled()) return {};
  const list = symbols.filter((s) => s in MAP);
  const [res, prevs] = await Promise.all([pool(list, 8, (s) => chart(s, '1y', '1d', 10 * 60_000)), previousCloses(list)]);
  const out: Record<string, Yearly> = {};
  res.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    const bars = repairBars(toBars(r.value), Object.values(r.value.events?.splits ?? {}), B3_BOND_ETFS.has(list[i]));
    const quote = lastQuote(list[i], bars, r.value.meta, prevs[list[i]] ?? (missingDay(r.value) ? null : undefined));
    if (quote) out[list[i]] = { quote, bars, dy: yieldOf(Object.values(r.value.events?.dividends ?? {}), quote.price) };
  });
  return out;
}

export interface Yearly { quote: Quotes[string]; bars: Bar[]; dy?: number }

/** Rendimentos dos últimos 12 meses sobre o preço (%). Sem nenhum registrado, não dá para saber se é zero ou falta de dado. */
export function yieldOf(dividends: { date: number; amount: number }[], price: number, now = Date.now() / 1000): number | undefined {
  const sum = dividends.filter((d) => d.date > now - 365 * 86400 && d.amount > 0).reduce((a, d) => a + d.amount, 0);
  return sum > 0 && price > 0 ? (sum / price) * 100 : undefined;
}

/** Fechamento anterior de cada ativo, em lotes: a série diária às vezes vem sem os últimos pregões. */
async function previousCloses(symbols: string[]): Promise<Record<string, number>> {
  const lots: string[][] = [];
  for (let i = 0; i < symbols.length; i += 20) lots.push(symbols.slice(i, i + 20));
  const res = await pool(lots, 4, (lot) => cached<Record<string, { chartPreviousClose?: number | null }>>(`yh:spark:${lot[0]}:${lot.length}`, 10 * 60_000, () =>
    getJSON(`https://query1.finance.yahoo.com/v8/finance/spark?range=1d&interval=1d&symbols=${lot.map((s) => encodeURIComponent(MAP[s])).join(',')}`, { headers: HEADERS })));
  const out: Record<string, number> = {};
  res.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    for (const s of lots[i]) { const p = r.value[MAP[s]]?.chartPreviousClose; if (p && p > 0) out[s] = p; }
  });
  return out;
}

/** Algum dos últimos pregões veio vazio? Então a penúltima vela não é o fechamento anterior. */
const missingDay = (r: ChartResult) => {
  const c = r.indicators?.quote?.[0]?.close ?? [];
  let i = c.length - 1;
  while (i >= 0 && c[i] == null) i--;
  return i > 0 && c[i - 1] == null;
};

/**
 * Cotação a partir das velas diárias: a última é o pregão mais recente. O fechamento anterior vem em `prevClose`;
 * sem ele vale a penúltima vela, e null (não dá para saber) deixa o ativo sem cotação em vez de mostrar variação errada.
 */
export function lastQuote(symbol: string, bars: Bar[], meta: ChartResult['meta'] = {}, prevClose?: number | null): Quotes[string] | undefined {
  if (prevClose === null) return undefined;
  const last = bars[bars.length - 1];
  if (!last) return undefined;
  const price = last.close;
  const prev = prevClose ?? bars[bars.length - 2]?.close ?? last.open;
  return {
    symbol, price, prevClose: prev, change: price - prev, changePct: (price / prev - 1) * 100,
    open: last.open, high: last.high, low: last.low, volume: last.volume, volumeFin: last.volume * price,
    updatedAt: Math.max(last.time, meta?.regularMarketTime ?? 0) * 1000, source: 'delayed', delayMin: 15, provider: 'Yahoo Finance',
  };
}

export const YAHOO_SYMBOLS = Object.keys(MAP);
