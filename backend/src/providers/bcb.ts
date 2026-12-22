import { cached, getJSON } from '../cache.js';
import { getDb, type Db } from '../funds/db.js';
import { BCB_SERIES } from '../symbols.js';
import type { History, Period, Provider, Quotes } from '../types.js';

// Banco Central do Brasil — Sistema Gerenciador de Séries Temporais (SGS), sem chave
// A API limita consultas diárias a janelas de até 10 anos (e "ultimos" a 99 registros).
const fmt = (d: Date) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
/** Janela que começa `from` dias atrás e termina `to` dias atrás. */
const url = (code: number, from: number, to: number) => {
  const end = new Date(Date.now() - to * 86400_000), start = new Date(Date.now() - from * 86400_000);
  return `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?formato=json&dataInicial=${fmt(start)}&dataFinal=${fmt(end)}`;
};
const parseDate = (d: string) => { const [dd, mm, yy] = d.split('/'); return Date.UTC(+yy, +mm - 1, +dd) / 1000; };

export interface Point { time: number; value: number }
export interface Row { data: string; valor: string }

/**
 * Consulta a API do Banco Central, instável: responde 503 com frequência e trava com períodos longos.
 * Por isso vai em janelas de até 400 dias, uma de cada vez, cada uma com `tries` tentativas.
 * `done` guarda as janelas já baixadas: chamar de novo com o mesmo mapa continua de onde parou.
 */
export async function fetchSeries(sym: string, days: number, tries = 1, done = new Map<string, Row[]>()): Promise<Point[]> {
  const rows: Row[] = [];
  for (let to = 0; to < days; to += 401) {
    const u = url(BCB_SERIES[sym], Math.min(days, to + 400), to);
    for (let i = 1; ; i++) {
      try {
        const part = done.get(u) ?? await getJSON<Row[]>(u, { timeout: 8000 });
        done.set(u, part);
        rows.push(...part);
        break;
      }
      catch (e) { if (i >= tries) throw e; await new Promise((r) => setTimeout(r, i * 1500)); }
    }
  }
  // a série da Selic meta inclui datas futuras (vigência); mantém só até hoje
  const now = Date.now() / 1000;
  // série mensal: o mês da emenda vem nas duas janelas
  const seen = new Set<number>();
  return rows.map((r) => ({ time: parseDate(r.data), value: parseFloat(r.valor) }))
    .filter((r) => r.time <= now && isFinite(r.value) && !seen.has(r.time) && seen.add(r.time)).sort((a, b) => a.time - b.time);
}

/** Cópia gravada no banco por jobs/bcb-series.ts. */
export async function storedSeries(db: Db, sym: string): Promise<Point[]> {
  const { rows: [r] } = await db.query<{ days: number[]; rates: number[] }>('select days, rates from public.bcb_series where symbol = $1', [sym]);
  return r ? r.days.map((d, i) => ({ time: d * 86400, value: Number(r.rates[i]) })) : [];
}

/** A série está em dia? CDI e Selic saem todo dia útil; o IPCA, uma vez por mês e com data do mês anterior. */
export function isFresh(sym: string, points: Point[]): boolean {
  const last = points[points.length - 1]?.time ?? 0;
  return Date.now() / 1000 - last < (sym === 'IPCA' ? 75 : 7) * 86400;
}

/** Lê a cópia do banco; só consulta o Banco Central ao vivo se ela faltar ou estiver velha. `n` = pregões aproximados (máx. ~10 anos). */
async function series(sym: string, n: number): Promise<Point[]> {
  // o IPCA de cada mês tem a data do dia 1º: um mês de folga para o primeiro não ficar de fora
  const days = Math.min(3650, Math.ceil(n * 1.45) + 7 + (sym === 'IPCA' ? 31 : 0));
  const saved = await cached(`bcb:db:${sym}`, 30 * 60_000, async () => {
    const db = await getDb();
    const points = db ? await storedSeries(db, sym) : [];
    if (!points.length) throw new Error('série ainda não gravada');
    return points;
  }).catch(() => [] as Point[]);
  const recent = () => saved.filter((p) => p.time >= Date.now() / 1000 - days * 86400);
  if (isFresh(sym, saved)) return recent();
  try {
    return await cached(`bcb:${sym}:${days}`, 6 * 3600_000, () => fetchSeries(sym, days));
  } catch (e) {
    if (recent().length) return recent();
    throw e;
  }
}

export const bcb: Provider = {
  id: 'bcb', name: 'Banco Central (SGS)', scope: 'Selic meta, CDI e IPCA',
  enabled: () => true,
  note: 'API oficial, sem chave. Atualização diária, com cópia no banco do site.',
  supports: (s: string) => s in BCB_SERIES,

  async quotes(symbols: string[]): Promise<Quotes> {
    const out: Quotes = {};
    for (const sym of symbols.filter((s) => s in BCB_SERIES)) {
      // uma série fora do ar não derruba as outras
      const rows = await series(sym, 400).catch((e) => { console.warn(`[bcb] ${sym}:`, (e as Error).message); return [] as Point[]; });
      if (!rows.length) continue;
      const last = rows[rows.length - 1].value;
      const prev = rows.length > 1 ? rows[rows.length - 2].value : last;
      out[sym] = {
        symbol: sym, price: last, prevClose: prev, change: last - prev, changePct: prev ? ((last - prev) / prev) * 100 : 0,
        open: last, high: last, low: last, volume: 0, volumeFin: 0, updatedAt: rows[rows.length - 1].time * 1000,
        source: 'live', provider: 'Banco Central', spark: rows.slice(-120).map((r) => r.value),
      };
    }
    return out;
  },

  async history(symbol: string, period: Period): Promise<History | null> {
    if (!(symbol in BCB_SERIES)) return null;
    const n = ({ '1D': 5, '1S': 7, '1M': 25, '3M': 70, '6M': 130, '1A': 260, '5A': 1300, MAX: 2500 } as Record<Period, number>)[period];
    const rows = await series(symbol, n).catch((e) => { if (n > 1300) return series(symbol, 1300); throw e; });
    const seen = new Set<number>();
    const bars = rows.filter((r) => !seen.has(r.time) && seen.add(r.time))
      .map((r) => ({ time: r.time, open: r.value, high: r.value, low: r.value, close: r.value, volume: 0 }));
    return { bars, intraday: false, source: 'live' };
  },
};
