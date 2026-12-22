/**
 * Banco dos fundos (Postgres do Supabase). Sem DATABASE_URL o site segue com os fundos de exemplo.
 * Para testar sem Supabase, PGLITE_DIR aponta para um Postgres local em arquivo (só desenvolvimento).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface Db {
  query<T = any>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
  /** Vários comandos SQL de uma vez (migração). */
  script(sql: string): Promise<void>;
  end(): Promise<void>;
}

let current: Promise<Db | null> | null = null;

export const fundsConfigured = () => !!(process.env.DATABASE_URL || process.env.PGLITE_DIR);

/** Conexão preguiçosa e compartilhada; null quando não há banco configurado. */
export function getDb(): Promise<Db | null> {
  current ??= open();
  return current;
}

/** Testes trocam o banco por um em memória. */
export function setDb(db: Db | null) { current = Promise.resolve(db); }

async function open(): Promise<Db | null> {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg');
    const url = process.env.DATABASE_URL;
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    // serverless: poucas conexões por instância; o pooler do Supabase (porta 6543) segura o resto
    const pool = new pg.Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 3), ssl: local ? undefined : { rejectUnauthorized: false }, idleTimeoutMillis: 10_000 });
    return {
      query: (text, params) => pool.query(text, params as any[]) as Promise<{ rows: any[] }>,
      script: async (sql) => { await pool.query(sql); },
      end: () => pool.end(),
    };
  }
  if (process.env.PGLITE_DIR) return pglite(process.env.PGLITE_DIR);
  return null;
}

/** Postgres em WebAssembly (desenvolvimento e testes). `dir` vazio = só em memória. */
export async function pglite(dir?: string): Promise<Db> {
  // nome em variável: o empacotador da Vercel não tenta levar este pacote de desenvolvimento
  const lib = '@electric-sql/pglite';
  const { PGlite } = await import(lib) as typeof import('@electric-sql/pglite');
  const { pg_trgm } = await import(lib + '/contrib/pg_trgm') as typeof import('@electric-sql/pglite/contrib/pg_trgm');
  if (dir) mkdirSync(dir, { recursive: true });
  const db = await PGlite.create(dir || undefined, { extensions: { pg_trgm } });
  return {
    query: (text, params) => db.query(text, params as any[]) as Promise<{ rows: any[] }>,
    script: async (sql) => { await db.exec(sql); },
    end: () => db.close(),
  };
}

/** Cria as tabelas se ainda não existirem (mesma migração do Supabase). */
const migration = (name: string) => readFileSync(fileURLToPath(new URL(`../../../supabase/migrations/${name}`, import.meta.url)), 'utf8');

/** Cria as tabelas dos fundos (003) e aplica a 004 (XP e fundos sem cota diária), se ainda faltarem. */
export async function ensureSchema(db: Db) {
  const { rows: [col] } = await db.query<{ t: string | null; xp: boolean }>(
    `select to_regclass('public.funds')::text as t, exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'funds' and column_name = 'xp_name') as xp`);
  if (col?.t && col.xp) return;
  if (col?.t) { await db.script(migration('004_funds_xp.sql')); return; }
  const sql = migration('003_funds.sql') + '\n' + migration('004_funds_xp.sql');
  await db.script(await withoutMissingRoles(db, sql));
}

/** Cria a tabela das séries do Banco Central (005), se ainda faltar. */
export async function ensureBcbSchema(db: Db) {
  const { rows: [r] } = await db.query<{ t: string | null }>(`select to_regclass('public.bcb_series')::text as t`);
  if (!r?.t) await db.script(await withoutMissingRoles(db, migration('005_bcb_series.sql')));
}

/** Cria a tabela dos dados dos ETFs (006), se ainda faltar. */
export async function ensureEtfSchema(db: Db) {
  const { rows: [r] } = await db.query<{ t: string | null }>(`select to_regclass('public.etf_info')::text as t`);
  if (!r?.t) await db.script(await withoutMissingRoles(db, migration('006_etf_info.sql')));
}

/** Fora do Supabase não existem os papéis da API pública. */
async function withoutMissingRoles(db: Db, sql: string) {
  const { rows: roles } = await db.query<{ n: number }>(`select count(*)::int as n from pg_roles where rolname in ('anon','authenticated')`);
  return roles[0]?.n === 2 ? sql : sql.replace(/^revoke .*$/m, '');
}
