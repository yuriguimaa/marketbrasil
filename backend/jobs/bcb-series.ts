/**
 * Guarda no banco do site as séries do Banco Central (CDI, Selic e IPCA, últimos 10 anos).
 * Roda algumas vezes por dia (.github/workflows/bcb.yml). A API do Banco Central sai do ar com
 * frequência: o que não vier agora fica como está e entra na próxima execução.
 */
import { fileURLToPath } from 'node:url';
import { ensureBcbSchema, getDb, type Db } from '../src/funds/db.js';
import { fetchSeries, isFresh, storedSeries, type Point, type Row } from '../src/providers/bcb.js';
import { BCB_SERIES } from '../src/symbols.js';

const DAY = 86400;
const YEARS_10 = 3650;

/** Grava a série, a menos que ela venha vazia ou termine antes da que já está no banco. */
export async function saveSeries(db: Db, symbol: string, points: Point[]): Promise<boolean> {
  if (points.length < 2) return false;
  const days = '{' + points.map((p) => Math.round(p.time / DAY)).join(',') + '}';
  const rates = '{' + points.map((p) => p.value).join(',') + '}';
  const { rows } = await db.query(`insert into public.bcb_series as s (symbol, days, rates) values ($1, $2::integer[], $3::double precision[])
    on conflict (symbol) do update set days = excluded.days, rates = excluded.rates, updated_at = now()
    where excluded.days[cardinality(excluded.days)] >= s.days[cardinality(s.days)] and cardinality(excluded.days) >= cardinality(s.days) * 0.9
    returning symbol`, [symbol, days, rates]);
  return rows.length > 0;
}

export async function run({ attempts = 8, waitMs = 60_000, done = new Map<string, Row[]>(), fetcher = (s: string, days: number) => fetchSeries(s, days, 4, done), log = console.log as (m: string) => void } = {}) {
  const db = await getDb();
  if (!db) throw new Error('Configure DATABASE_URL (Supabase) ou PGLITE_DIR (banco local).');
  await ensureBcbSchema(db);
  let pending = Object.keys(BCB_SERIES);
  for (let i = 1; pending.length && i <= attempts; i++) {
    if (i > 1) await new Promise((r) => setTimeout(r, waitMs));
    const failed: string[] = [];
    // uma de cada vez: o Banco Central recusa chamadas simultâneas
    for (const s of pending) {
      try {
        const points = await fetcher(s, YEARS_10);
        log(`${s}: ${points.length} valores, ${await saveSeries(db, s, points) ? 'gravados' : 'ignorados (o banco já tem uma série mais completa)'}`);
      } catch (e) { failed.push(s); log(`${s}: tentativa ${i} falhou (${(e as Error).message})`); }
    }
    pending = failed;
  }
  // Banco Central fora do ar por algumas horas não é problema; série velha é
  const stale: string[] = [];
  for (const s of pending) if (!isFresh(s, await storedSeries(db, s))) stale.push(s);
  if (stale.length) throw new Error(`sem dados recentes no banco: ${stale.join(', ')}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run().then(() => process.exit(0), (e) => { console.error((e as Error).message); process.exit(1); });
}
