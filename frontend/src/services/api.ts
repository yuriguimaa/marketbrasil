/**
 * Cliente HTTP do backend. O frontend NUNCA chama provedores externos
 * diretamente: toda integração (B3, EUA, cripto, fundamentos, notícias)
 * fica no serviço de dados em /backend.
 */
import type { Bar, EtfInfo, Fundamentals, NewsItem, Period, ProviderStatus, Quote } from '../types';

export type CalCategory = 'inflation' | 'centralBanks' | 'employment' | 'activity' | 'confidence' | 'trade' | 'bonds' | 'holiday' | 'other';
export interface CalEvent {
  id: string; time: number; allDay?: boolean; country: 'BR' | 'US' | 'EU'; title: string;
  importance: 1 | 2 | 3; category: CalCategory; actual?: string; forecast?: string; previous?: string; source: string;
}
export interface EconCalendar { from: number; to: number; events: CalEvent[]; updatedAt: number; partial: string[] }

/** Fundo como o backend devolve (dados da CVM). */
export interface FundDTO {
  id: string; cnpj: string; name: string; legalName: string; kind: string; category: string; cvmClass: string | null; anbima: string | null;
  benchmark: string | null; manager: string | null; administrator: string | null; audience: string | null; open: boolean | null;
  adminFee: number | null; perfFee: number | null; minInvestment: number | null; redemptionDays: number | null; netWorth: number | null; holders: number | null;
  firstDate: string | null; lastDate: string | null; quota: number | null; prevQuota: number | null;
  returns: { month?: number; year?: number; m12?: number; m24?: number }; vol12m: number | null;
  xp?: { name: string; risk: number | null; minInvestment: number | null; quotation: string | null; settlement: string | null } | null;
}
export interface FundList { total: number; rows: FundDTO[]; counts: Record<string, number>; updatedAt: string | null; xpTotal?: number }

const BASE: string = (import.meta as any).env?.VITE_API_URL ?? '/api';

async function get<T>(path: string, timeoutMs = 6000): Promise<T | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(BASE + path, { signal: ctrl.signal, headers: authHeaders() });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Ponto de extensão para autenticação (JWT/sessão). */
let token: string | null = null;
export const setAuthToken = (t: string | null) => { token = t; };
const authHeaders = (): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});

export const api = {
  status: () => get<{ ok: boolean; time: number; providers: ProviderStatus[]; history?: string[]; fundamentals?: string[]; funds?: boolean }>('/status', 3000),
  quotes: (symbols: string[]) =>
    get<{ quotes: Record<string, Quote & { spark?: number[] }> }>('/quotes?symbols=' + encodeURIComponent(symbols.join(',')), 20000),
  history: (symbol: string, period: Period) =>
    get<{ bars: Bar[]; intraday: boolean; source: Quote['source'] }>(`/history?symbol=${encodeURIComponent(symbol)}&period=${period}`, 10000),
  perf: (symbols: string[]) =>
    get<{ refs: Record<string, Record<number, number>> }>('/perf?symbols=' + encodeURIComponent(symbols.join(',')), 30000),
  stocks: () => get<{ quotes: Record<string, Quote>; refs: Record<string, Record<number, number>>; dy: Record<string, number>; at?: number }>('/stocks', 30000),
  fiis: () => get<{ quotes: Record<string, Quote>; refs: Record<string, Record<number, number>>; dy: Record<string, number>; at?: number }>('/fiis', 30000),
  etfs: () => get<{ quotes: Record<string, Quote>; refs: Record<string, Record<number, number>>; info?: Record<string, EtfInfo>; at?: number }>('/etfs', 30000),
  fundamentals: (symbol: string) => get<Fundamentals>(`/fundamentals?symbol=${encodeURIComponent(symbol)}`),
  calendar: () => get<EconCalendar>('/calendar', 30000),
  funds: (params: URLSearchParams) => get<FundList>('/funds?' + params.toString(), 15000),
  fundsLookup: (ids: string[]) => get<{ rows: FundDTO[] }>('/funds/lookup?ids=' + ids.join(','), 10000),
  fundHistory: (id: string, from?: string) => get<{ id: string; points: [number, number][] }>(`/funds/${id}/history${from ? '?from=' + from : ''}`, 15000),
  assetNews: (symbol: string) => get<{ items: NewsItem[]; updatedAt: number }>('/news/asset?symbol=' + encodeURIComponent(symbol), 15000),
  news: (q?: string, limit = 40) =>
    get<{ items: NewsItem[]; updatedAt: number }>(`/news?limit=${limit}${q ? '&q=' + encodeURIComponent(q) : ''}`, 9000),
};
