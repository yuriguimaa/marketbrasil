/**
 * Importação dos fundos de investimento da CVM para o banco do site.
 *
 *   npm run funds:import -w backend            atualização diária: últimos 26 meses de cotas
 *   npm run funds:import -w backend -- --full  carga completa: cotas desde jan/2021 (uma vez)
 *
 * Precisa de DATABASE_URL (Postgres do Supabase) ou, para testar localmente, PGLITE_DIR.
 * Fontes (dados abertos, uso livre): cadastro de fundos e classes, extrato anual e informe diário.
 * Os fundos de data/xp-funds.json (lista da XP, veja jobs/xp-funds.ts) ganham os dados da XP e entram mesmo sem cota diária.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import '../src/config.js';
import { ensureSchema, getDb, type Db } from '../src/funds/db.js';
import {
  audienceOf, categoryOf, cleanSeries, continues, digits, epochDay, isoOf, isSubclass, kindOf, num, orNull, pick, plain, readCsv,
  returnsOf, sane, shortName, subclassLabel, yearChunks, type Category, type Returns,
} from './cvm.js';
import { loadXpFunds, type XpFund } from './xp-funds.js';

const BASE = 'https://dados.cvm.gov.br/dados/FI';
/** O informe diário mensal começa em 2021; antes disso a CVM só tem arquivos anuais. */
export const FIRST_MONTH = '2021-01';

// ---------- montagem ----------

interface ClassInfo {
  legalName: string; kind: string; category: Category; cvmClass: string | null; anbima: string | null; benchmark: string | null;
  manager: string | null; administrator: string | null; audience: string | null; open: boolean | null; netWorth?: number;
}
interface Extrato { date: string; minInvestment: number | null; adminFee: number | null; perfFee: number | null; redemptionDays: number | null; anbima: string | null }
interface Raw { days: number[]; quotas: number[]; pl?: number; holders?: number; lastDay: number }

export interface FundRow extends ClassInfo, Returns {
  id: string; name: string; search: string;
  minInvestment: number | null; adminFee: number | null; perfFee: number | null; redemptionDays: number | null;
  /** Datas e cotas ficam nulas nos fundos da XP sem informe diário na CVM (FIP, FII, FIDC, Fiagro). */
  holders: number | null; firstDate: string | null; lastDate: string | null; lastQuota: number | null; prevQuota: number | null;
  xp: XpFund | null;
  /** A cota recomeçou ao virar subclasse: o histórico anterior a firstDate não é comparável e sai do banco. */
  restarted?: boolean;
}

/** Junta cadastro, extrato e informes diários (um mês por vez, para não segurar 2 GB de texto na memória). */
export class FundBuilder {
  private classes = new Map<string, ClassInfo>();
  private extratos = new Map<string, Extrato>();
  private series = new Map<string, Raw>();
  private xp = new Map<string, XpFund>();
  private subNames = new Map<string, string>();
  private maxDay = 0;

  /** Fundos disponíveis na XP: entram mesmo sem cota diária, exclusivos ou em fase pré-operacional. Chamar antes do cadastro. */
  setXp(list: XpFund[]) {
    this.xp = new Map(list.map((f) => [f.id, f]));
  }

  /** CNPJs da lista da XP que não estão no cadastro da CVM. */
  get xpMissing() { return [...this.xp.keys()].filter((id) => !this.classes.has(id)); }

  /** registro_classe.csv, registro_fundo.csv e registro_subclasse.csv (cadastro pós-Resolução CVM 175). */
  setRegistry(classesCsv: string, fundsCsv: string, subclassesCsv = '') {
    for (const r of readCsv(subclassesCsv)) this.subNames.set(r('ID_Subclasse'), r('Denominacao_Social'));
    const parent = new Map<string, { manager: string; administrator: string }>();
    for (const r of readCsv(fundsCsv)) parent.set(r('ID_Registro_Fundo'), { manager: r('Gestor'), administrator: r('Administrador') });
    for (const r of readCsv(classesCsv)) {
      const cnpj = r('CNPJ_Classe');
      if (!cnpj) continue;
      const inXp = this.xp.has(digits(cnpj));
      if (inXp ? /cancelad|liquida/i.test(r('Situacao')) : !/^em funcionamento/i.test(r('Situacao')) || r('Exclusivo') === 'S') continue;
      const kind = kindOf(r('Tipo_Classe'));
      const p = parent.get(r('ID_Registro_Fundo'));
      this.classes.set(digits(cnpj), {
        legalName: r('Denominacao_Social').replace(/\s+/g, ' '),
        kind,
        category: categoryOf(kind, r('Classificacao')),
        cvmClass: orNull(r('Classificacao')) ?? kind,
        anbima: orNull(r('Classificacao_Anbima')),
        benchmark: orNull(r('Indicador_Desempenho')),
        manager: orNull(p?.manager ?? ''),
        administrator: orNull(p?.administrator ?? ''),
        audience: audienceOf(r('Publico_Alvo')),
        open: r('Forma_Condominio') ? /aberto/i.test(r('Forma_Condominio')) : null,
        netWorth: num(r('Patrimonio_Liquido')),
      });
    }
  }

  get registered() { return this.classes.size; }

  /** extrato_fi_AAAA.csv: taxas, aplicação mínima e prazo de resgate (fica o mais recente de cada fundo). */
  addExtrato(csv: string) {
    for (const r of readCsv(csv)) {
      const id = digits(pick(r, 'CNPJ_FUNDO_CLASSE', 'CNPJ_FUNDO'));
      if (!this.classes.has(id)) continue;
      const date = r('DT_COMPTC');
      const prev = this.extratos.get(id);
      if (prev && prev.date >= date) continue;
      const pay = num(r('QT_DIA_PAGTO_RESGATE')) ?? num(r('QT_DIA_RESGATE_COTAS'));
      this.extratos.set(id, {
        date,
        minInvestment: sane(num(r('APLIC_MIN')), 1e10),
        adminFee: sane(num(r('TAXA_ADM')), 10),
        perfFee: r('EXISTE_TAXA_PERFM') === 'N' ? 0 : sane(num(r('TAXA_PERFM')), 100),
        redemptionDays: pay != null && pay >= 0 && pay <= 3650 ? Math.round(pay) : null,
        anbima: orNull(r('CLASSE_ANBIMA')),
      });
    }
  }

  /** inf_diario_fi_AAAAMM.csv: cota, patrimônio e cotistas de cada dia. */
  addDaily(csv: string) {
    for (const r of readCsv(csv)) {
      const id = digits(pick(r, 'CNPJ_FUNDO_CLASSE', 'CNPJ_FUNDO'));
      if (!this.classes.has(id)) continue;
      const q = num(r('VL_QUOTA'));
      const date = r('DT_COMPTC');
      if (!q || q <= 0 || date.length < 10) continue;
      const day = epochDay(date);
      const key = id + '|' + r('ID_SUBCLASSE');
      let s = this.series.get(key);
      if (!s) this.series.set(key, (s = { days: [], quotas: [], lastDay: 0 }));
      s.days.push(day);
      s.quotas.push(q);
      if (day >= s.lastDay) { s.lastDay = day; s.pl = num(r('VL_PATRIM_LIQ')); s.holders = num(r('NR_COTST')); }
      if (day > this.maxDay) this.maxDay = day;
    }
  }

  /** Subclasse que representa o fundo: a vendida na XP, quando o nome diz qual é; senão, a de maior patrimônio. */
  private mainSubclass(id: string, subs: [string, Raw][]): Raw | undefined {
    const last = Math.max(...subs.map(([, s]) => s.lastDay));
    const active = subs.filter(([, s]) => s.lastDay >= last - 10);
    const label = subclassLabel(this.xp.get(id)?.name ?? '');
    const named = label ? active.filter(([sub]) => isSubclass(this.subNames.get(sub) ?? '', label)) : [];
    return (named.length ? named : active).map(([, s]) => s).sort((x, y) => (y.pl ?? 0) - (x.pl ?? 0))[0];
  }

  /**
   * Um fundo por CNPJ de classe. Vale a série da classe enquanto ela é informada; se as cotas passaram a
   * sair só por subclasse, vale a da subclasse, emendada na da classe quando a cota continua de uma para a
   * outra. Saem fundos sem cota nos últimos 45 dias (encerrados ou que pararam de informar).
   */
  finish(): { funds: FundRow[]; quotes: Map<string, { days: number[]; quotas: number[] }>; lastDay: number } {
    const byFund = new Map<string, { main?: Raw; subs: [string, Raw][] }>();
    for (const [key, s] of this.series) {
      const [id, sub] = key.split('|');
      let g = byFund.get(id);
      if (!g) byFund.set(id, (g = { subs: [] }));
      if (sub) g.subs.push([sub, s]); else g.main = s;
    }
    const chosen = new Map<string, Raw & { restarted?: boolean }>();
    for (const [id, { main, subs }] of byFund) {
      const sub = subs.length ? this.mainSubclass(id, subs) : undefined;
      if (!sub || (main && main.lastDay >= sub.lastDay - 10)) { chosen.set(id, main!); continue; }
      if (!main) { chosen.set(id, sub); continue; }
      const before = cleanSeries(main.days, main.quotas), after = cleanSeries(sub.days, sub.quotas);
      if (continues(before, after)) chosen.set(id, { ...sub, days: [...before.days, ...after.days], quotas: [...before.quotas, ...after.quotas] });
      // com poucos dias da classe na janela baixada não dá para julgar a virada: não apaga o histórico já gravado
      else chosen.set(id, { ...sub, restarted: before.days.length >= 30 });
    }
    this.series.clear();
    const funds: FundRow[] = [];
    const quotes = new Map<string, { days: number[]; quotas: number[] }>();
    const row = (id: string, s: Raw | null, days: number[], quotas: number[]): FundRow => {
      const c = this.classes.get(id)!;
      const e = this.extratos.get(id);
      const xp = this.xp.get(id) ?? null;
      const name = shortName(c.legalName);
      return {
        ...c,
        id, name,
        anbima: c.anbima ?? e?.anbima ?? null,
        netWorth: s?.pl ?? c.netWorth,
        holders: s?.holders != null ? Math.round(s.holders) : null,
        minInvestment: e?.minInvestment ?? null, adminFee: e?.adminFee ?? null, perfFee: e?.perfFee ?? null, redemptionDays: e?.redemptionDays ?? null,
        firstDate: days.length ? isoOf(days[0]) : null, lastDate: days.length ? isoOf(days[days.length - 1]) : null,
        lastQuota: quotas.length ? quotas[quotas.length - 1] : null, prevQuota: quotas.length > 1 ? quotas[quotas.length - 2] : null,
        ...(days.length ? returnsOf(days, quotas) : {}),
        xp,
        search: plain(`${name} ${c.legalName} ${xp?.name ?? ''} ${c.manager ?? ''} ${id}`),
      };
    };
    for (const [id, s] of chosen) {
      // fundo da XP fica mesmo com a cota parada (a lista diz que ele está à venda)
      if (s.lastDay < this.maxDay - 45 && !this.xp.has(id)) continue;
      const { days, quotas } = cleanSeries(s.days, s.quotas);
      if (!days.length && !this.xp.has(id)) continue;
      funds.push({ ...row(id, s, days, quotas), restarted: s.restarted });
      if (days.length) quotes.set(id, { days, quotas });
    }
    // fundos da XP sem informe diário (FIP, FII, FIDC, Fiagro): só cadastro e dados da XP
    for (const id of this.xp.keys()) if (this.classes.has(id) && !chosen.has(id)) funds.push(row(id, null, [], []));
    return { funds, quotes, lastDay: this.maxDay };
  }
}

// ---------- gravação ----------

const COLS = ['id', 'name', 'legal_name', 'kind', 'category', 'cvm_class', 'anbima', 'benchmark', 'manager', 'administrator', 'audience', 'open',
  'admin_fee', 'perf_fee', 'min_investment', 'redemption_days', 'net_worth', 'holders', 'first_date', 'last_date', 'last_quota', 'prev_quota',
  'ret_month', 'ret_year', 'ret_12m', 'ret_24m', 'vol_12m', 'search',
  'xp_name', 'xp_risk', 'xp_min_investment', 'xp_quotation', 'xp_settlement'] as const;
const fin = (v: number | undefined | null) => (v != null && Number.isFinite(v) ? v : null);
const rowValues = (f: FundRow) => [f.id, f.name, f.legalName, f.kind, f.category, f.cvmClass, f.anbima, f.benchmark, f.manager, f.administrator, f.audience, f.open,
  fin(f.adminFee), fin(f.perfFee), fin(f.minInvestment), f.redemptionDays, fin(f.netWorth), f.holders, f.firstDate, f.lastDate, fin(f.lastQuota), fin(f.prevQuota),
  fin(f.month), fin(f.year), fin(f.m12), fin(f.m24), fin(f.vol12m), f.search,
  f.xp?.name ?? null, f.xp?.risk != null ? Math.round(f.xp.risk) : null, fin(f.xp?.minInvestment), f.xp?.quotation ?? null, f.xp?.settlement ?? null];

async function batches<T>(xs: T[], size: number, fn: (part: T[]) => Promise<unknown>) {
  for (let i = 0; i < xs.length; i += size) await fn(xs.slice(i, i + size));
}

export interface WriteOptions {
  /** Anos cujos blocos de cotas são regravados (os que foram baixados inteiros). */
  years: number[];
  /** Na carga completa a data de início vem do histórico; na diária, mantém a gravada se for mais antiga. */
  full: boolean;
  log?: (msg: string) => void;
}

export async function writeFunds(db: Db, built: ReturnType<FundBuilder['finish']>, { years, full, log = () => {} }: WriteOptions) {
  const { funds, quotes } = built;
  const updates = COLS.filter((c) => c !== 'id').map((c) => c === 'first_date' && !full
    ? `first_date = least(funds.first_date, excluded.first_date)` : `${c} = excluded.${c}`).join(', ');
  await batches(funds, 400, async (part) => {
    const params: unknown[] = [];
    const values = part.map((f) => '(' + rowValues(f).map((v) => { params.push(v); return '$' + params.length; }).join(',') + ')');
    await db.query(`insert into public.funds (${COLS.join(',')}) values ${values.join(',')}
      on conflict (id) do update set ${updates}, updated_at = now()`, params);
  });
  log(`${funds.length} fundos gravados`);
  const cut = funds.filter((f) => f.restarted && f.firstDate);
  await batches(cut, 400, async (part) => {
    const params = ['{' + part.map((f) => f.id).join(',') + '}', '{' + part.map((f) => f.firstDate).join(',') + '}'];
    const from = '(select unnest($1::text[]) as id, unnest($2::date[]) as d) c';
    await db.query(`update public.funds f set first_date = c.d from ${from} where f.id = c.id`, params);
    await db.query(`delete from public.fund_quotes q using ${from} where q.fund_id = c.id and q.year < extract(year from c.d)`, params);
  });
  if (cut.length) log(`${cut.length} fundos com histórico a partir da criação da subclasse`);

  const lit = (xs: number[], digitsAfter?: number) => '{' + xs.map((x) => (digitsAfter == null ? x : +x.toPrecision(digitsAfter))).join(',') + '}';
  for (const y of years) {
    const rows: [string, number, string, string][] = [];
    for (const [id, s] of quotes) {
      const c = yearChunks(s.days, s.quotas).get(y);
      if (c) rows.push([id, y, lit(c.days), lit(c.quotas, 8)]);
    }
    await batches(rows, 300, async (part) => {
      const params: unknown[] = [];
      const values = part.map((r) => { params.push(...r); const n = params.length; return `($${n - 3}, $${n - 2}::smallint, $${n - 1}::smallint[], $${n}::real[])`; });
      await db.query(`insert into public.fund_quotes (fund_id, year, days, quotas) values ${values.join(',')}
        on conflict (fund_id, year) do update set days = excluded.days, quotas = excluded.quotas`, params);
    });
    log(`${y}: cotas de ${rows.length} fundos`);
  }

  // fundos encerrados saem do site; trava de segurança contra um arquivo da CVM vindo pela metade
  const { rows: [{ n }] } = await db.query<{ n: number }>('select count(*)::int as n from public.funds');
  if (funds.length >= n * 0.8) {
    const ids = '{' + funds.map((f) => f.id).join(',') + '}';
    const { rows } = await db.query<{ n: number }>('with d as (delete from public.funds where id <> all($1::text[]) returning 1) select count(*)::int as n from d', [ids]);
    if (rows[0]?.n) log(`${rows[0].n} fundos encerrados removidos`);
  } else log(`atenção: só ${funds.length} fundos nesta importação contra ${n} no banco; nenhum foi removido`);
}

// ---------- download ----------

const CACHE = process.env.CVM_CACHE_DIR || fileURLToPath(new URL('../.cache/cvm/', import.meta.url));
const latin1 = new TextDecoder('latin1');

async function download(url: string): Promise<Uint8Array | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(180_000), headers: { 'User-Agent': 'MarketBrasil/0.1 (importacao de dados abertos da CVM)' } });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return new Uint8Array(await res.arrayBuffer());
    } catch (e) {
      if (attempt >= 3) throw e;
      await new Promise((r) => setTimeout(r, attempt * 5000));
    }
  }
}

/** Baixa (ou reaproveita do cache, para meses fechados) e devolve os arquivos de dentro, como texto. */
async function fetchFiles(url: string, { reuse }: { reuse: boolean }): Promise<Record<string, string> | null> {
  const local = join(CACHE, url.split('/').pop()!);
  let bytes: Uint8Array | null = null;
  if (reuse && existsSync(local)) bytes = readFileSync(local);
  else {
    bytes = await download(url);
    if (!bytes) return null;
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(local, bytes);
  }
  if (!url.endsWith('.zip')) return { [url.split('/').pop()!]: latin1.decode(bytes) };
  return Object.fromEntries(Object.entries(unzipSync(bytes)).map(([name, b]) => [name, latin1.decode(b)]));
}

const monthsBetween = (from: string, to: string) => {
  const out: string[] = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++; } }
  return out;
};

export async function run({ full = false, from, reuseAll = false, log = console.log }: { full?: boolean; from?: string; reuseAll?: boolean; log?: (m: string) => void } = {}) {
  const db = await getDb();
  if (!db) throw new Error('Configure DATABASE_URL (Supabase) ou PGLITE_DIR (banco local) para importar os fundos.');
  await ensureSchema(db);

  const now = new Date();
  const thisMonth = now.toISOString().slice(0, 7);
  const back = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 26, 1)).toISOString().slice(0, 7);
  const start = [from ?? (full ? FIRST_MONTH : back), FIRST_MONTH].sort().pop()!;
  // meses fechados há mais de dois meses quase nunca mudam: vêm do cache, quando houver
  const fresh = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1)).toISOString().slice(0, 7);

  const b = new FundBuilder();
  const xp = loadXpFunds();
  b.setXp(xp);
  log('cadastro de fundos e classes…');
  const reg = await fetchFiles(`${BASE}/CAD/DADOS/registro_fundo_classe.zip`, { reuse: reuseAll });
  if (!reg?.['registro_classe.csv'] || !reg['registro_fundo.csv']) throw new Error('cadastro da CVM indisponível');
  b.setRegistry(reg['registro_classe.csv'], reg['registro_fundo.csv'], reg['registro_subclasse.csv']);
  log(`${b.registered} classes em funcionamento, não exclusivas (ou na lista da XP)`);
  if (xp.length) log(`lista da XP: ${xp.length} fundos, ${b.xpMissing.length} fora do cadastro da CVM${b.xpMissing.length ? ' (' + b.xpMissing.slice(0, 5).join(', ') + ')' : ''}`);

  for (const y of [now.getUTCFullYear() - 1, now.getUTCFullYear()]) {
    const ex = await fetchFiles(`${BASE}/DOC/EXTRATO/DADOS/extrato_fi_${y}.csv`, { reuse: reuseAll });
    if (ex) Object.values(ex).forEach((t) => b.addExtrato(t));
  }

  const months = monthsBetween(start, thisMonth);
  for (const ym of months) {
    const files = await fetchFiles(`${BASE}/DOC/INF_DIARIO/DADOS/inf_diario_fi_${ym.replace('-', '')}.zip`, { reuse: reuseAll || ym < fresh });
    if (!files) { log(`${ym}: ainda não publicado`); continue; }
    Object.values(files).forEach((t) => b.addDaily(t));
    log(`${ym}: lido`);
  }

  const built = b.finish();
  if (!built.funds.length) throw new Error('nenhum fundo com cota recente: arquivos da CVM vazios?');
  // só regrava anos baixados inteiros (na diária, o ano corrente e o anterior)
  const [sy, sm] = start.split('-').map(Number);
  const years: number[] = [];
  for (let y = sm === 1 ? sy : sy + 1; y <= now.getUTCFullYear(); y++) years.push(y);
  log(`gravando: ${built.funds.length} fundos, cotas até ${isoOf(built.lastDay)}, anos ${years.join(', ')}`);
  await writeFunds(db, built, { years, full: full || start === FIRST_MONTH, log });
  await db.end();
  log('pronto');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
  run({ full: process.argv.includes('--full'), from: arg('from'), reuseAll: process.argv.includes('--reuse') })
    .catch((e) => { console.error(e); process.exit(1); });
}

