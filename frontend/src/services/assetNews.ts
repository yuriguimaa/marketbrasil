import { useEffect, useMemo, useState } from 'react';
import type { NewsItem } from '../types';
import { api } from './api';

/** Notícia de um ou mais ativos escolhidos. */
export type AssetNewsItem = NewsItem & { about: string[] };
type Entry = { at: number; items: NewsItem[] | null };

const TTL = 10 * 60_000;
const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<Entry>>();

/** Notícias de um ativo (`null` = falha), guardadas por 10 minutos e sem pedidos repetidos. */
function loadAssetNews(symbol: string): Promise<Entry> {
  const hit = store.get(symbol);
  if (hit?.items && Date.now() - hit.at < TTL) return Promise.resolve(hit);
  let p = inflight.get(symbol);
  if (!p) {
    p = api.assetNews(symbol).then((r) => { const e: Entry = { at: Date.now(), items: r?.items ?? null }; store.set(symbol, e); return e; })
      .finally(() => inflight.delete(symbol));
    inflight.set(symbol, p);
  }
  return p;
}

/** Junta as listas por data; a mesma notícia de dois ativos aparece uma vez, com os dois códigos. */
export function mergeNews(lists: [string, NewsItem[]][]): AssetNewsItem[] {
  const out = new Map<string, AssetNewsItem>();
  for (const [symbol, items] of lists) {
    for (const n of items) {
      const k = n.url ?? n.title;
      const e = out.get(k);
      if (!e) out.set(k, { ...n, about: [symbol] });
      else if (!e.about.includes(symbol)) e.about.push(symbol);
    }
  }
  return [...out.values()].sort((a, b) => b.publishedAt - a.publishedAt);
}

export function useAssetNews(symbols: string[]): { items: AssetNewsItem[]; loading: boolean; failed: boolean } {
  const key = symbols.join(',');
  const [, bump] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => key.split(',').filter(Boolean).forEach((s) => { void loadAssetNews(s).then(() => { if (alive) bump((n) => n + 1); }); });
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, TTL);
    return () => { alive = false; clearInterval(t); };
  }, [key]);
  const entries = symbols.map((s) => store.get(s));
  const stamp = entries.map((e) => e?.at ?? 0).join();
  const items = useMemo(() => mergeNews(key.split(',').filter(Boolean).map((s) => [s, store.get(s)?.items ?? []])), [key, stamp]);
  return { items, loading: entries.some((e) => !e), failed: entries.length > 0 && entries.every((e) => e && !e.items) };
}
