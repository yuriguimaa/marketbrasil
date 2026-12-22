/**
 * Leitura dos dados abertos de fundos da CVM (dados.cvm.gov.br) e cálculos da importação.
 * Funções puras: quem baixa e grava é o cvm-funds.ts.
 */

export const DAY = 86_400_000;

/** CSV da CVM: separado por ponto e vírgula, sem aspas. Devolve uma função que lê cada coluna pelo nome. */
export function* readCsv(text: string): Generator<(col: string) => string> {
  let start = 0;
  let header: Map<string, number> | null = null;
  while (start < text.length) {
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    let line = text.slice(start, end);
    start = end + 1;
    if (line.endsWith('\r')) line = line.slice(0, -1);
    if (!line) continue;
    const cells = line.split(';');
    if (!header) { header = new Map(cells.map((c, i) => [c.trim().replace(/^\uFEFF/, ''), i])); continue; }
    const h = header;
    yield (col: string) => { const i = h.get(col); return i == null ? '' : (cells[i] ?? '').trim(); };
  }
}

/** Primeira coluna que existir no arquivo (os nomes mudaram com a Resolução CVM 175). */
export const pick = (row: (c: string) => string, ...cols: string[]) => { for (const c of cols) { const v = row(c); if (v) return v; } return ''; };

export const digits = (s: string) => s.replace(/\D/g, '').padStart(14, '0').slice(-14);
export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const num = (s: string) => { if (!s) return undefined; const n = Number(s.replace(',', '.')); return Number.isFinite(n) ? n : undefined; };
/** Dias desde 1970-01-01 (UTC) de uma data AAAA-MM-DD. */
export const epochDay = (iso: string) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY);
export const isoOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

// ---------- nome curto ----------

const ABBREV: [RegExp, string][] = [
  [/FUNDO DE INVESTIMENTO EM COTAS DE FUNDOS DE INVESTIMENTO FINANCEIRO/g, 'FIC FIF'],
  [/FUNDO DE INVESTIMENTO FINANCEIRO EM COTAS DE FUNDOS DE INVESTIMENTO/g, 'FIC FIF'],
  [/FUNDO DE INVESTIMENTO EM COTAS DE FIF/g, 'FIC FIF'],
  [/FUNDO DE INVESTIMENTO EM COTAS DE FUNDOS DE INVESTIMENTO EM DIREITOS CREDIT[OÓ]RIOS N[AÃ]O[- ]PADRONIZADOS/g, 'FIC FIDC NP'],
  [/FUNDO DE INVESTIMENTO EM COTAS DE FUNDOS DE INVESTIMENTO EM DIREITOS CREDIT[OÓ]RIOS/g, 'FIC FIDC'],
  [/FUNDO DE INVESTIMENTO EM COTAS DE FUNDOS DE INVESTIMENTO/g, 'FIC FI'],
  [/FUNDO DE INVESTIMENTO EM DIREITOS CREDIT[OÓ]RIOS N[AÃ]O[- ]PADRONIZADOS/g, 'FIDC NP'],
  [/FUNDO DE INVESTIMENTO EM DIREITOS CREDIT[OÓ]RIOS/g, 'FIDC'],
  [/FUNDO DE INVESTIMENTO IMOBILI[AÁ]RIO/g, 'FII'],
  [/FUNDO DE INVESTIMENTO EM PARTICIPA[CÇ][OÕ]ES/g, 'FIP'],
  [/FUNDO DE INVESTIMENTO NAS CADEIAS PRODUTIVAS AGROINDUSTRIAIS/g, 'FIAGRO'],
  [/FUNDO DE INVESTIMENTO FINANCEIRO/g, 'FIF'],
  [/FUNDO DE INVESTIMENTO/g, 'FI'],
  [/FUNDO DE [IÍ]NDICE/g, 'ETF'],
  [/CR[EÉ]DITO PRIVADO/g, 'CP'],
  [/LONGO PRAZO/g, 'LP'],
  [/INVESTIMENTO NO EXTERIOR/g, 'IE'],
  [/[-–,]?\s*(DE )?RESP(ONSABILIDADE|\.)? LIMITADA\.?/g, ''],
  [/\bRESP LTDA\b/g, ''],
];
const UPPER = new Set(['FIC', 'FIF', 'FI', 'FIDC', 'NP', 'FII', 'FIP', 'FIAGRO', 'ETF', 'CP', 'LP', 'IE', 'DI', 'CDI', 'IPCA', 'IMA', 'IMA-B', 'IRF-M', 'IDKA', 'ESG', 'USD', 'BRL', 'S.A.', 'SA', 'LTDA', 'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'XP', 'BTG', 'BB', 'RF', 'MM', 'FX', 'ASA', 'JGP', 'SPX', 'AZ', 'BNP', 'UBS', 'KDO']);
const LOWER = new Set(['de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'para', 'com']);

/** "QUARTER PRECATÓRIOS FUNDO DE INVESTIMENTO EM COTAS DE FUNDOS DE INVESTIMENTO FINANCEIRO" → "Quarter Precatórios FIC FIF". */
export function shortName(legal: string): string {
  let s = legal.toUpperCase().replace(/\s+/g, ' ').trim();
  for (const [re, to] of ABBREV) s = s.replace(re, to);
  s = s.replace(/\s+/g, ' ').replace(/\s*[-–,]\s*$/, '').trim();
  return s.split(' ').map((w, i) => {
    if (UPPER.has(w) || /\d/.test(w) || !/[AEIOUÁÉÍÓÚÂÊÔÃÕ]/.test(w)) return w;
    const lw = w.toLowerCase();
    if (i > 0 && LOWER.has(lw)) return lw;
    return lw.replace(/(^|[-/(])(\p{L})/gu, (_, p, c) => p + c.toUpperCase());
  }).join(' ');
}

// ---------- classificação ----------

export type Category = 'renda-fixa' | 'multimercado' | 'acoes' | 'cambial' | 'fidc' | 'fii' | 'fip' | 'fiagro' | 'outros';

export function kindOf(tipoClasse: string): string {
  const t = tipoClasse.toUpperCase();
  for (const k of ['FIAGRO', 'FIDC', 'FIIM', 'FII', 'FIP', 'FAPI', 'FUNCINE', 'FIF']) if (t.includes(k)) return k;
  return t.replace(/^CLASSES? DE COTAS DE FUNDOS /, '').trim() || 'FI';
}

export function categoryOf(kind: string, classificacao: string): Category {
  if (kind === 'FIDC') return 'fidc';
  if (kind === 'FII') return 'fii';
  if (kind === 'FIP') return 'fip';
  if (kind === 'FIAGRO') return 'fiagro';
  const c = plain(classificacao);
  if (c.includes('renda fixa')) return 'renda-fixa';
  if (c.includes('acoes')) return 'acoes';
  if (c.includes('multimercado')) return 'multimercado';
  if (c.includes('cambial')) return 'cambial';
  return 'outros';
}

export function audienceOf(publico: string): 'geral' | 'qualificado' | 'profissional' | null {
  const p = plain(publico);
  if (p.includes('profissiona')) return 'profissional';
  if (p.includes('qualificad')) return 'qualificado';
  if (p.includes('geral')) return 'geral';
  return null;
}

/** Texto vazio ou "não se aplica" vira null. */
export const orNull = (s: string) => (!s || /^n[aã]o se aplica$|^n\/a$/i.test(s.trim()) ? null : s.trim());

// ---------- séries de cotas ----------

export interface Series { days: number[]; quotas: number[]; pl?: number; holders?: number; lastDay: number }

/** Ordena por data, fica com o último valor de cada dia e remove cotas absurdas isoladas (erro de digitação na CVM). */
export function cleanSeries(days: number[], quotas: number[]): { days: number[]; quotas: number[] } {
  const byDay = new Map<number, number>();
  days.forEach((d, i) => { const q = quotas[i]; if (q > 0 && Number.isFinite(q)) byDay.set(d, q); });
  const ds = [...byDay.keys()].sort((a, b) => a - b);
  const qs = ds.map((d) => byDay.get(d)!);
  const keep = qs.map((q, i) => {
    if (i === 0 || i === qs.length - 1) return true;
    const a = qs[i - 1], b = qs[i + 1];
    const jump = (x: number, y: number) => Math.abs(x / y - 1);
    return !(jump(q, a) > 0.5 && jump(q, b) > 0.5 && jump(b, a) < 0.2);
  });
  return { days: ds.filter((_, i) => keep[i]), quotas: qs.filter((_, i) => keep[i]) };
}

export interface Returns { month?: number; year?: number; m12?: number; m24?: number; vol12m?: number }

/**
 * Rentabilidade acumulada, como a página de fundos sempre calculou: mês e ano partem da última cota
 * do período anterior; 12M e 24M, da cota de um e dois anos antes. Sem histórico suficiente, fica vazio.
 */
export function returnsOf(days: number[], quotas: number[]): Returns {
  const n = days.length;
  if (!n) return {};
  const lastDay = days[n - 1], last = quotas[n - 1];
  const d = new Date(lastDay * DAY);
  const [y, m, day] = [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()];
  const since = (limitMs: number) => {
    const limit = Math.floor(limitMs / DAY);
    let ref: number | undefined;
    for (let i = 0; i < n && days[i] <= limit; i++) ref = quotas[i];
    return ref ? (last / ref - 1) * 100 : undefined;
  };
  // volatilidade anualizada dos retornos diários dos últimos 12 meses
  const from = lastDay - 365;
  const rets: number[] = [];
  for (let i = 1; i < n; i++) if (days[i - 1] >= from) rets.push(Math.log(quotas[i] / quotas[i - 1]));
  let vol12m: number | undefined;
  if (rets.length >= 100) {
    const mean = rets.reduce((s, r) => s + r, 0) / rets.length;
    vol12m = Math.sqrt(rets.reduce((s, r) => s + (r - mean) ** 2, 0) / (rets.length - 1) * 252) * 100;
  }
  return {
    month: since(Date.UTC(y, m, 1) - DAY),
    year: since(Date.UTC(y, 0, 1) - DAY),
    m12: since(Date.UTC(y - 1, m, day)),
    m24: since(Date.UTC(y - 2, m, day)),
    vol12m,
  };
}

/** Divide uma série em blocos anuais: dia do ano (1 a 366) e cota. */
export function yearChunks(days: number[], quotas: number[]): Map<number, { days: number[]; quotas: number[] }> {
  const out = new Map<number, { days: number[]; quotas: number[] }>();
  days.forEach((d, i) => {
    const y = new Date(d * DAY).getUTCFullYear();
    const doy = d - Math.round(Date.UTC(y, 0, 1) / DAY) + 1;
    let c = out.get(y);
    if (!c) out.set(y, (c = { days: [], quotas: [] }));
    c.days.push(doy);
    c.quotas.push(quotas[i]);
  });
  return out;
}

/** Valores sensatos ou nada: o extrato da CVM às vezes traz a taxa em reais em vez de %. */
export const sane = (v: number | undefined, max: number) => (v != null && v >= 0 && v <= max ? v : null);

// ---------- subclasses (Resolução CVM 175) ----------

/** Subclasse citada no nome comercial ("... - Subclasse II", "... - Sub A"), sem acento. */
export function subclassLabel(name: string): string | null {
  const m = /\bsub(?:classe)?\s+(.+)$/.exec(plain(name));
  return m ? m[1].split(/\s[-–]\s/)[0].trim() : null;
}

/** O nome oficial da subclasse é o do rótulo? "I" não casa com "II"; rótulo longo pode vir cortado na lista. */
export function isSubclass(official: string, label: string): boolean {
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const end = label.length >= 5 ? '' : '(?![a-z0-9])';
  const o = plain(official);
  return new RegExp(`\\bsubclasse\\s+(?:de\\s+cotas\\s+)?["“']?${esc}${end}`).test(o);
}

/**
 * A cota da subclasse continua a da classe? Só se a virada couber na oscilação normal do fundo: ao criar
 * subclasses, muitos reiniciam ou reajustam a cota, e emendar as séries inventaria uma rentabilidade.
 */
export function continues(before: { days: number[]; quotas: number[] }, after: { days: number[]; quotas: number[] }): boolean {
  const n = before.days.length;
  if (!n || !after.days.length) return false;
  const gap = after.days[0] - before.days[n - 1];
  if (gap <= 0 || gap > 10) return false;
  const qs = before.quotas.slice(-61);
  const moves = qs.slice(1).map((q, i) => q / qs[i] - 1);
  const sd = moves.length < 10 ? 0 : Math.sqrt(moves.reduce((s, m) => s + m * m, 0) / moves.length);
  return Math.abs(after.quotas[0] / before.quotas[n - 1] - 1) <= Math.max(0.003, 3 * sd);
}
