/**
 * Patrimônio, gestora e administradora dos ETFs da B3, do cadastro público da CVM.
 * Roda junto com as taxas do Banco Central (.github/workflows/bcb.yml).
 * O ETF é achado pela razão social da lista da B3 (as duas bases usam o mesmo nome registrado).
 */
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { ensureEtfSchema, getDb, type Db } from '../src/funds/db.js';
import { b3Funds } from './b3-etfs.js';
import { digits, num, readCsv, shortName } from './cvm.js';

const REGISTRY = 'https://dados.cvm.gov.br/dados/FI/CAD/DADOS/registro_fundo_classe.zip';

export interface EtfInfoRow { ticker: string; cnpj: string; netWorth: number | null; netWorthDate: string | null; manager: string | null; administrator: string | null }

/** Razão social sem os trechos que cada base escreve de um jeito. */
export const nameKey = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ')
  .replace(/RESPONSABILIDADE LIMITADA|FUNDO DE INVESTIMENTO|CLASSE UNICA|CLASSE DE COTAS|(FUNDO|CLASSE) DE INDICE|\bDE\b|\bDO\b|\bETF\b/g, '').replace(/[^A-Z0-9+]/g, '');

const BRANDS: [RegExp, string][] = [
  [/BLACKROCK/, 'BlackRock'], [/BRADESCO/, 'Bradesco'], [/^BB /, 'BB Asset'], [/^ITAU/, 'Itaú Asset'], [/^INVESTO/, 'Investo'], [/^BTG/, 'BTG Pactual'], [/^XP /, 'XP Asset'],
  [/^HASHDEX/, 'Hashdex'], [/^GALAPAGOS/, 'Galapagos'], [/^PHRONESIS/, 'Phronesis'], [/^GRAO/, 'Grão'], [/^NU /, 'Nu Asset'], [/^QR /, 'QR Asset'], [/^BUENA VISTA/, 'Buena Vista'],
  [/^LETO/, 'Leto'], [/^SAFRA/, 'Safra'], [/^EMPIRICUS/, 'Empiricus'], [/^PLURAL/, 'Plural'], [/^3R /, '3R'], [/^CAIXA/, 'Caixa'], [/^TRIGONO/, 'Trígono'], [/^HEDGE/, 'Hedge'], [/^MONTE BRAVO/, 'Monte Bravo'],
];
export function brandName(legal: string): string | null {
  const s = legal.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  return s ? BRANDS.find(([re]) => re.test(s))?.[1] ?? shortName(legal) : null;
}

export function matchEtfs(list: { acronym: string; fundName: string }[], classesCsv: string, fundsCsv: string): EtfInfoRow[] {
  const funds = new Map<string, { name: string; manager: string; administrator: string }>();
  for (const r of readCsv(fundsCsv)) funds.set(r('ID_Registro_Fundo'), { name: r('Denominacao_Social'), manager: r('Gestor'), administrator: r('Administrador') });
  const byName = new Map<string, Map<string, Omit<EtfInfoRow, 'ticker'>>>();
  for (const r of readCsv(classesCsv)) {
    if (/cancelad/i.test(r('Situacao')) || !r('CNPJ_Classe')) continue;
    const f = funds.get(r('ID_Registro_Fundo'));
    const pl = num(r('Patrimonio_Liquido')) || null;
    const row = {
      cnpj: digits(r('CNPJ_Classe')), netWorth: pl, netWorthDate: pl ? r('Data_Patrimonio_Liquido') || null : null,
      manager: brandName(f?.manager ?? ''), administrator: f?.administrator ? shortName(f.administrator) : null,
    };
    for (const n of new Set([r('Denominacao_Social'), f?.name ?? ''].map(nameKey))) {
      if (!n) continue;
      if (!byName.has(n)) byName.set(n, new Map());
      byName.get(n)!.set(row.cnpj, row);
    }
  }
  const out: EtfInfoRow[] = [];
  for (const e of list) {
    const hit = [...(byName.get(nameKey(e.fundName))?.values() ?? [])];
    if (hit.length === 1) out.push({ ticker: e.acronym + '11', ...hit[0] }); // nome ambíguo: melhor sem dado do que com o dado de outro fundo
  }
  return out;
}

export async function saveEtfs(db: Db, rows: EtfInfoRow[]) {
  const col = (k: keyof EtfInfoRow) => rows.map((r) => r[k]);
  await db.query(`insert into public.etf_info (ticker, cnpj, net_worth, net_worth_date, manager, administrator)
    select * from unnest($1::text[], $2::text[], $3::double precision[], $4::date[], $5::text[], $6::text[])
    on conflict (ticker) do update set cnpj = excluded.cnpj, net_worth = excluded.net_worth, net_worth_date = excluded.net_worth_date,
      manager = excluded.manager, administrator = excluded.administrator, updated_at = now()`,
  [col('ticker'), col('cnpj'), col('netWorth'), col('netWorthDate'), col('manager'), col('administrator')]);
}

async function run() {
  const db = await getDb();
  if (!db) throw new Error('Configure DATABASE_URL (Supabase) ou PGLITE_DIR (banco local).');
  await ensureEtfSchema(db);
  const [list, res] = await Promise.all([b3Funds(), fetch(REGISTRY, { signal: AbortSignal.timeout(120_000) })]);
  if (!res.ok) throw new Error(`cadastro da CVM: ${res.status}`);
  const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
  const text = (n: string) => new TextDecoder('latin1').decode(zip[n]);
  const rows = matchEtfs(list, text('registro_classe.csv'), text('registro_fundo.csv'));
  if (rows.length < list.length * 0.8) throw new Error(`só ${rows.length} de ${list.length} ETFs no cadastro da CVM: nada foi gravado`);
  await saveEtfs(db, rows);
  console.log(`${rows.length} de ${list.length} ETFs gravados, ${rows.filter((r) => r.netWorth).length} com patrimônio`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run().then(() => process.exit(0), (e) => { console.error((e as Error).message); process.exit(1); });
}
