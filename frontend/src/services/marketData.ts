/**
 * Serviço de dados de mercado do frontend.
 * Combina dados do backend (quando conectado) com o gerador de demonstração,
 * marcando a origem de cada cotação: 'live', 'delayed' ou 'demo'.
 */
import { useSyncExternalStore } from 'react';
import type { Asset, Fundamentals, History, Period, ProviderStatus, Quote } from '../types';
import { ALL_ASSETS, getAsset } from '../data/universe';
import { RENAMED } from '../data/renamed';
import { getFund, isFundId, onFundsRegistered, registeredFunds } from '../data/funds';
import type { EtfInfo, FundInfo } from '../types';
import { demoFundamentals, demoHistory, demoPerf, demoQuote, demoSpark, demoTick } from '../data/demo';
import { api } from './api';

export interface MarketState {
  quotes: Record<string, Quote>;
  sparks: Record<string, number[]>;
  lastUpdate: number;
  backend: 'checking' | 'online' | 'offline';
  providers: ProviderStatus[];
  liveCount: number;
  /** Fundos reais da CVM disponíveis no backend (senão, só os de exemplo). */
  funds: boolean;
  /** Muda quando chegam variações, dividendos ou cadastros, que ficam fora das cotações. */
  refsVersion: number;
}

let state: MarketState = {
  quotes: {}, sparks: {}, lastUpdate: 0, backend: 'checking', providers: [], liveCount: 0, funds: false, refsVersion: 0,
};
/** Ativos com gerador de demonstração (os demais só aparecem com dados reais). */
const DEMO_ASSETS = ALL_ASSETS.filter((a) => !a.realOnly);
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };

const liveSparks: Record<string, number[]> = {};
let timer: ReturnType<typeof setInterval> | undefined;
let statusChecked = 0;

/** Últimas cotações reais recebidas (mantidas entre ciclos). */
const lastLive: Record<string, { q: Quote; spark: number[] }> = {};
/** Cadastro e rendimentos dos ETFs da B3 (chegam com as cotações deles). */
let etfInfos: Record<string, EtfInfo> = {};
export const getEtfInfo = (symbol: string): EtfInfo | undefined => etfInfos[symbol];
let busy = false;

/** Cotações da rota de ações, para completar as principais (que vêm de outra rota). */
let stockQuotes: Record<string, Quote> = {};
const dayOf = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
/**
 * Completa a cotação de uma ação principal: valor de mercado que faltou e fechamento anterior já sem o provento
 * na data ex, como nas demais ações. Só vale se as duas cotações forem do mesmo dia.
 */
export function completeQuote(q: Quote, full?: Quote): Quote {
  if (!full) return q;
  const out = { ...q, marketCap: q.marketCap ?? full.marketCap };
  if (!(full.prevClose > 0) || dayOf(q.updatedAt) !== dayOf(full.updatedAt)) return out;
  const change = q.price - full.prevClose;
  return { ...out, prevClose: full.prevClose, change, changePct: (change / full.prevClose) * 100 };
}

function compose(): { quotes: Record<string, Quote>; sparks: Record<string, number[]> } {
  const quotes: Record<string, Quote> = {};
  const sparks: Record<string, number[]> = {};
  for (const a of ALL_ASSETS) {
    const l = lastLive[a.symbol];
    const pl = etfInfos[a.symbol]?.netWorth;
    if (l) { quotes[a.symbol] = pl ? { ...l.q, marketCap: pl } : a.realOnly ? l.q : completeQuote(l.q, stockQuotes[a.symbol]); sparks[a.symbol] = l.spark; continue; }
    if (a.realOnly) continue;
    quotes[a.symbol] = demoQuote(a);
    sparks[a.symbol] = demoSpark(a);
  }
  for (const [old, now] of Object.entries(RENAMED)) if (quotes[now]) { quotes[old] = quotes[now]; sparks[old] = sparks[now]; }
  for (const f of registeredFunds()) {
    const q = fundQuote(f);
    if (q) { quotes[f.symbol] = q; sparks[f.symbol] = [q.prevClose, q.price]; }
  }
  return { quotes, sparks };
}

/** Cota oficial do último dia informado à CVM, como cotação do fundo. */
function fundQuote(f: FundInfo): Quote | undefined {
  if (f.quota == null) return undefined;
  const prev = f.prevQuota ?? f.quota;
  const p = f.quota;
  return {
    symbol: f.symbol, price: p, prevClose: prev, change: p - prev, changePct: prev ? (p / prev - 1) * 100 : 0,
    open: p, high: p, low: p, volume: 0, volumeFin: 0, marketCap: f.netWorth,
    updatedAt: f.quotaDate ? Date.parse(f.quotaDate + 'T21:00:00Z') : Date.now(), source: 'live', provider: 'CVM',
  };
}

// fundos chegam aos poucos do backend: entram nas cotações assim que são registrados
onFundsRegistered(() => { state = { ...state, ...compose() }; emit(); });

async function refresh() {
  demoTick(DEMO_ASSETS);
  // sem o servidor, publica já; com ele, uma vez só por ciclo, quando as cotações chegam
  if (state.backend !== 'online') {
    state = { ...state, ...compose(), lastUpdate: Date.now() };
    emit();
  }
  if (busy) return;
  busy = true;
  try { await refreshBackend(); } finally { busy = false; }
}

async function refreshBackend() {
  let backend = state.backend;
  let providers = state.providers;
  // na abertura, tudo sai junto: esperar um para pedir o outro somava as demoras
  const askQuotes = () => api.quotes(DEMO_ASSETS.filter((a) => a.cls !== 'fund').map((a) => a.symbol));
  const early = backend === 'checking' ? askQuotes() : null;
  if (early) { void loadEtfs(); void loadStocks(); void loadFiis(); }
  if (backend !== 'online' || Date.now() - statusChecked > 60_000) {
    const st = await api.status();
    statusChecked = Date.now();
    backend = st?.ok ? 'online' : 'offline';
    providers = st?.providers ?? [];
    historySet = new Set(st?.history ?? []);
    fundamentalsSet = new Set(st?.fundamentals ?? []);
    fundsLive = !!st?.funds;
  }

  if (backend === 'online') {
    const res = await (early ?? askQuotes());
    if (res?.quotes) {
      for (const [sym, q] of Object.entries(res.quotes)) {
        const a = ALL_ASSETS.find((x) => x.symbol === sym);
        if (!a || !isFinite(q.price)) continue;
        const { spark, ...quote } = q;
        let sp: number[];
        if (spark?.length) sp = spark;
        else {
          const arr = (liveSparks[sym] ??= [q.prevClose]);
          if (arr[arr.length - 1] !== q.price) arr.push(q.price);
          if (arr.length > 300) arr.shift();
          sp = arr.length > 1 ? arr : [q.prevClose, q.price];
        }
        // campos não informados pelo provedor (ex.: market cap) ficam vazios, nunca fictícios
        lastLive[sym] = { q: { marketCap: undefined, ...quote }, spark: sp };
      }
    } else {
      backend = 'offline';
    }
  } else {
    for (const k of Object.keys(lastLive)) delete lastLive[k];
    etfsAt = 0; stocksAt = 0; fiisAt = 0;
  }

  state = { ...state, ...compose(), lastUpdate: Date.now(), backend, providers, liveCount: Object.keys(lastLive).length, funds: backend === 'online' && fundsLive };
  emit();
  markReady();
  if (backend === 'online' && Object.keys(lastLive).length) { void warmPerf(); void loadEtfs(); void loadStocks(); void loadFiis(); }
}

/** Resposta guardada na CDN há mais de 15 minutos: aparece na hora, e a atualizada é pedida 20 segundos depois. */
const nextLoad = (at?: number) => (at && Date.now() - at > 15 * 60_000 ? Date.now() - 10 * 60_000 + 20_000 : Date.now());

let etfsAt = 0;
/** Todos os ETFs da B3, em lote e a cada 10 minutos (a maioria negocia pouco). */
async function loadEtfs() {
  if (Date.now() - etfsAt < 10 * 60_000) return;
  etfsAt = Date.now();
  const res = await api.etfs();
  if (!res?.quotes) { etfsAt = Date.now() - 9 * 60_000; return; } // tenta de novo em 1 minuto
  etfsAt = nextLoad(res.at);
  etfInfos = res.info ?? {};
  for (const [s, q] of Object.entries(res.quotes)) {
    if (res.refs[s]) perfRefs.set(s, res.refs[s]);
    if ((getAsset(s)?.realOnly || !lastLive[s]) && isFinite(q.price)) lastLive[s] = { q, spark: [q.prevClose, q.price] };
  }
  state = { ...state, ...compose(), liveCount: Object.keys(lastLive).length, refsVersion: state.refsVersion + 1 };
  emit();
  etfsReady();
}

let stocksAt = 0;
/** Rendimentos de 12 meses das ações da B3 (% do preço). */
let stockDy: Record<string, number> = {};
/** Todas as ações da B3, no mesmo ritmo dos ETFs. As principais seguem com a cotação de cada ciclo. */
async function loadStocks() {
  if (Date.now() - stocksAt < 10 * 60_000) return;
  stocksAt = Date.now();
  const res = await api.stocks();
  if (!res?.quotes) { stocksAt = Date.now() - 9 * 60_000; return; }
  stocksAt = nextLoad(res.at);
  stockDy = res.dy ?? {};
  stockQuotes = res.quotes;
  for (const [s, q] of Object.entries(res.quotes)) {
    if (res.refs[s]) perfRefs.set(s, res.refs[s]);
    // a principal que ainda não recebeu a cotação do ciclo já aparece com a desta rota
    if ((getAsset(s)?.realOnly || !lastLive[s]) && isFinite(q.price)) lastLive[s] = { q, spark: [q.prevClose, q.price] };
  }
  state = { ...state, ...compose(), liveCount: Object.keys(lastLive).length, refsVersion: state.refsVersion + 1 };
  emit();
  stocksReady();
}

let fiisAt = 0;
/** Rendimentos de 12 meses dos FIIs (% do preço). */
let fiiDy: Record<string, number> = {};
/** Todos os FIIs, no mesmo ritmo. Os principais seguem com a cotação de cada ciclo. */
async function loadFiis() {
  if (Date.now() - fiisAt < 10 * 60_000) return;
  fiisAt = Date.now();
  const res = await api.fiis();
  if (!res?.quotes) { fiisAt = Date.now() - 9 * 60_000; return; }
  fiisAt = nextLoad(res.at);
  fiiDy = res.dy ?? {};
  for (const [s, q] of Object.entries(res.quotes)) {
    if (res.refs[s]) perfRefs.set(s, res.refs[s]);
    if ((getAsset(s)?.realOnly || !lastLive[s]) && isFinite(q.price)) lastLive[s] = { q, spark: [q.prevClose, q.price] };
  }
  state = { ...state, ...compose(), liveCount: Object.keys(lastLive).length, refsVersion: state.refsVersion + 1 };
  emit();
  fiisReady();
}
let fiisReady: () => void = () => {};
const fiisLoaded = new Promise<void>((r) => { fiisReady = r; });
let stocksReady: () => void = () => {};
const stocksLoaded = new Promise<void>((r) => { stocksReady = r; });
let etfsReady: () => void = () => {};
const etfsLoaded = new Promise<void>((r) => { etfsReady = r; });

/** Resolvido após a primeira consulta ao backend (sucesso ou falha). */
let markReady: () => void = () => {};
const backendReady = new Promise<void>((r) => { markReady = r; });
/** Espera a primeira resposta do backend (no máximo 8 s) e diz se há fundos da CVM. */
export async function fundsAvailable(): Promise<boolean> {
  if (state.backend === 'checking') await Promise.race([backendReady, new Promise((r) => setTimeout(r, 8000))]);
  return state.funds;
}

export function startMarketData(intervalSec: number) {
  if (timer) clearInterval(timer);
  everyMs = Math.max(2, intervalSec) * 1000;
  const run = () => { refreshedAt = Date.now(); void refresh(); };
  run();
  // aba em segundo plano não consulta nada; ao voltar, atualiza na hora se já passou da vez
  timer = setInterval(() => { if (!document.hidden) run(); }, everyMs);
  if (!watching) {
    watching = true;
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - refreshedAt >= everyMs) { refreshedAt = Date.now(); void refresh(); } });
  }
}
let everyMs = 15_000, refreshedAt = 0, watching = false;

export const refreshNow = () => refresh();

export function useMarket<T>(sel: (s: MarketState) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state));
}
export const useMarketState = () => useSyncExternalStore(subscribe, () => state);
export const getQuote = (symbol: string): Quote | undefined => state.quotes[symbol];

/**
 * Variação em N pregões. Calculada sobre o histórico de demonstração;
 * com o backend de histórico conectado, substituir por /history agregado no servidor.
 */
export const perf = (a: Asset, days: number): number | undefined => {
  const q = state.quotes[a.symbol];
  if (!q && a.realOnly) return undefined;
  // nunca mistura cotação real com histórico fictício
  if (q && q.source !== 'demo') {
    const ref = perfRefs.get(a.symbol)?.[days];
    return ref ? (q.price / ref - 1) * 100 : undefined;
  }
  return demoPerf(a, days);
};

/** Ativos com histórico/fundamentos reais no backend (informados por /api/status). */
let historySet = new Set<string>();
let fundamentalsSet = new Set<string>();
let fundsLive = false;

/** Fechamentos de referência (N pregões atrás) do histórico real, preenchidos por warmPerf. */
const perfRefs = new Map<string, Record<number, number>>();
let warmedAt = 0;
/** Uma chamada em lote para todos os ativos (antes era um histórico de 1 ano por ativo). */
async function warmPerf() {
  if (Date.now() - warmedAt < 30 * 60_000) return;
  warmedAt = Date.now();
  const syms = Object.keys(lastLive).filter((s) => historySet.has(s) && getAsset(s)?.cls !== 'rate' && !getAsset(s)?.realOnly);
  if (!syms.length) return;
  const res = await api.perf(syms);
  if (!res?.refs) { warmedAt = 0; return; } // tenta de novo no próximo ciclo
  for (const [s, r] of Object.entries(res.refs)) perfRefs.set(s, r);
  state = { ...state, refsVersion: state.refsVersion + 1 };
  emit();
}

const histCache = new Map<string, { at: number; h: History }>();
const histInflight = new Map<string, Promise<History>>();

/** Histórico com cache de 60 s e sem requisições duplicadas simultâneas. */
export function loadHistory(symbol: string, period: Period): Promise<History> {
  const key = symbol + ':' + period;
  const c = histCache.get(key);
  if (c && Date.now() - c.at < 60_000) return Promise.resolve(c.h);
  let p = histInflight.get(key);
  if (!p) {
    p = fetchHistory(symbol, period).finally(() => histInflight.delete(key));
    histInflight.set(key, p);
  }
  return p;
}

async function fetchHistory(symbol: string, period: Period): Promise<History> {
  const a = getAsset(symbol);
  if (!a) throw new Error('Ativo não encontrado: ' + symbol);
  const key = symbol + ':' + period;
  if (state.backend === 'checking') await Promise.race([backendReady, new Promise((r) => setTimeout(r, 8000))]);
  // fundo da CVM: só cotas oficiais. Sem elas, erro (um histórico inventado passaria por real).
  if (isFundId(symbol)) {
    const info = getFund(symbol);
    if (info?.live && info.quota == null) throw new Error('Fundo sem cota diária na CVM');
    const r = await api.fundHistory(symbol, fundHistoryFrom(period));
    if (!r?.points?.length) throw new Error('Histórico do fundo indisponível');
    const bars = r.points.map(([time, q]) => ({ time, open: q, high: q, low: q, close: q, volume: 0 }));
    const h: History = { symbol, period, intraday: false, bars, source: 'live' };
    histCache.set(key, { at: Date.now(), h });
    return h;
  }
  let h: History | null = null;
  // falha temporária (429, 5xx, rede): mostra o fictício agora, mas não o guarda, para tentar o real de novo
  let failed = false;
  if (state.backend === 'online' && historySet.has(symbol)) {
    const r = await api.history(symbol, period);
    if (r?.bars?.length) h = { symbol, period, intraday: r.intraday, bars: r.bars, source: r.source };
    else failed = true;
  }
  if (!h && a.realOnly) throw new Error('Histórico indisponível: sem negociação registrada no período');
  if (!h) {
    h = demoHistory(a, period);
    // ancora o histórico fictício na cotação real, se houver
    const q = state.quotes[symbol];
    const last = h.bars[h.bars.length - 1];
    if (q && q.source !== 'demo' && last) {
      const k = q.price / last.close;
      h = { ...h, bars: h.bars.map((b) => ({ ...b, open: b.open * k, high: b.high * k, low: b.low * k, close: b.close * k })) };
    }
  }
  if (!failed) histCache.set(key, { at: Date.now(), h });
  return h;
}

/** Primeiro dia pedido ao backend para cada período (com folga para achar a cota de referência). */
function fundHistoryFrom(period: Period): string | undefined {
  const days: Partial<Record<Period, number>> = { '1D': 40, '1S': 40, '1M': 40, '3M': 100, '6M': 195, '1A': 380, '5A': 1840 };
  const d = days[period];
  return d ? new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10) : undefined;
}

export async function loadFundamentals(a: Asset): Promise<Fundamentals> {
  // fundo da CVM: a taxa de administração vem do extrato anual (quando o fundo entrega)
  if (isFundId(a.symbol)) return { taxaAdm: getFund(a.symbol)?.adminFee, source: 'live' };
  if (isB3Etf(a)) {
    await Promise.race([etfsLoaded, new Promise((r) => setTimeout(r, 20_000))]);
    return etfFundamentals(a);
  }
  if (isB3Stock(a)) {
    const f = state.backend === 'online' && fundamentalsSet.has(a.symbol) ? await api.fundamentals(a.symbol) : null;
    await Promise.race([stocksLoaded, new Promise((r) => setTimeout(r, 20_000))]);
    return { ...stockFundamentals(a), ...(f?.pl != null ? { pl: f.pl } : {}) };
  }
  if (isB3Fii(a)) {
    const f = state.backend === 'online' && fundamentalsSet.has(a.symbol) ? await api.fundamentals(a.symbol) : null;
    await Promise.race([fiisLoaded, new Promise((r) => setTimeout(r, 20_000))]);
    return { ...fiiFundamentals(a), ...(f?.pvp != null ? { pvp: f.pvp } : {}) };
  }
  if (state.backend === 'online' && fundamentalsSet.has(a.symbol)) {
    const f = await api.fundamentals(a.symbol);
    if (f && f.source) return f;
  }
  return demoFundamentals(a);
}

/** Fundamentos de demonstração síncronos (para tabelas e rankings). */
export const fundamentalsSync = (a: Asset) => (isB3Etf(a) ? etfFundamentals(a) : isB3Stock(a) ? stockFundamentals(a) : isB3Fii(a) ? fiiFundamentals(a) : demoFundamentals(a));

/** Ações da B3: só o que tem fonte (rendimentos pagos). P/L, ROE e outros sem fonte ficam em branco, nunca sorteados. */
const isB3Stock = (a: Asset) => a.cls === 'stock' && a.market === 'BR';
const stockFundamentals = (a: Asset): Fundamentals => ({ dy: stockDy[a.symbol], source: 'delayed' });
/** FIIs: só os rendimentos pagos. P/VP não tem fonte conectada e fica em branco. */
const isB3Fii = (a: Asset) => a.cls === 'fii' && a.market === 'BR';
const fiiFundamentals = (a: Asset): Fundamentals => ({ dy: fiiDy[a.symbol], source: 'delayed' });
const isB3Etf = (a: Asset) => a.cls === 'etf' && a.market === 'BR';
const etfFundamentals = (a: Asset): Fundamentals => ({ dy: etfInfos[a.symbol]?.dy, source: 'delayed' });

/** Ação ou FII pouco negociado distorce altas e baixas: um único negócio pequeno pode mover o preço 20%. */
export const isLiquid = (a: Asset, q: Quote) => !a.realOnly || (a.cls === 'stock' ? q.volumeFin >= 1e6 : a.cls === 'fii' ? q.volumeFin >= 5e5 : true);
