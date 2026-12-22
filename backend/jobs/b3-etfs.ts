/**
 * Atualiza a lista de ETFs da B3 no código (página ETFs, busca e comparador), a partir da lista pública da própria B3.
 *   npm run etfs:list -w backend
 * Grava backend/src/b3-etfs.ts (códigos) e frontend/src/data/b3Etfs.ts (código, nome e categoria).
 * Só cadastro: preço e histórico vêm dos provedores de cotação.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SEGMENTS = ['ETF', 'ETF-RF', 'ETF-CRIPTO', 'ETF-FII'] as const;
type Segment = typeof SEGMENTS[number];
const API = 'https://sistemaswebb3-listados.b3.com.br/fundsListedProxy/Search/GetListFunds/';

/** Siglas que ficam em maiúsculas e palavras com grafia própria. */
const KEEP = new Set(('BB BTG B3 S&P ETF IMA-B IMAB IRF-M IRFM IBRX IBRX-50 IBRX-100 IBRX- IDIV IFNC IGCT IMAT ISE MSCI FTSE BRL USD US CDI DI IPCA IPCA+ LFT LFT-B DEX NEOS ESG IS GP V8 QR CME CF CE PF IDEX LBMA ID '
  + 'NYSE FANG+T XRP AI II IFIX IFIX-L IFIX-FFS IAGRO-FFS DAP5 IABR ITBR AUVP EX CMC AMC CSI SMLL BM&FBOVESPA ICO2 PIBB TRN XT STRC MVIS CLO P2 P3 B5 5+ B30 B35 B45 B50 B60 S1 NU DXY REITS').split(' '));
const WORDS: Record<string, string> = {
  ISHARES: 'iShares', 'BR+': 'BR+', DOLAR: 'Dólar', 'USD-BRL': 'USD-BRL', BESST: 'BESST', CHINEXT: 'ChiNext', IBOVESPA: 'Ibovespa', 'B-INDEX': 'B-Index', VETTAFI: 'VettaFi', IBOXX: 'iBoxx', ORANJEBTC: 'OranjeBTC', MARKETVECTOR: 'MarketVector', DEFI: 'DeFi', BLUESTAR: 'BlueStar', REITS: 'REITs', NU: 'Nu', REALBRL: 'Real BRL',
  INDICE: 'Índice', ENCHANCED: 'Enhanced', CICLICOS: 'Cíclicos', 'IMA-B5': 'IMA-B5', 'IMA-B5+': 'IMA-B5+', IMAB5: 'IMA-B5', 'IMAB5+': 'IMA-B5+', 'NASDAQ-100': 'Nasdaq-100', 'MVIS®US': 'MVIS US', 'S&P500®': 'S&P 500', 'RUSSELL®': 'Russell',
};
const SMALL = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'na', 'no', 'para', 'em']);

/** "BB ETF IBOVESPA FUNDO DE ÍNDICE RESPONSABILIDADE LIMITADA" → "BB ETF Ibovespa". */
export function etfName(raw: string): string {
  const s = raw.toUpperCase().replace(/\s+/g, ' ').trim()
    .replace(/^(CLASSE ÚNICA|CLASSE DE COTAS DO|CLASSE A DA) /, '')
    .replace(/BRLCLASSE/g, 'BRL CLASSE').replace(/^B- INDEX/, 'B-INDEX').replace(/ \(NDXHIEN\)/, '')
    .replace('E FUND MSCI', 'E-FUND MSCI').replace('CHINA A INCLUSION', 'CHINA-A INCLUSION')
    .replace(/ ?(FUNDO DE INVESTIMENTO|FUNDO DE [ÍI]NDICE|CLASSE DE [ÍI]NDICE|- RESPONSABILIDADE|DE RESPONSABILIDADE|RESPONSABILIDADE LIMITADA).*$/, '')
    .replace(/ DE$| -$/, '').trim();
  return s.split(' ').map((w, i) => {
    const [, open, core, close] = /^(\(?)(.*?)(\)?)$/.exec(w)!;
    if (WORDS[core]) return open + WORDS[core] + close;
    if (KEEP.has(core) || /\d/.test(core)) return w;
    if (i && SMALL.has(core.toLowerCase())) return w.toLowerCase();
    return open + core.toLowerCase().replace(/(^|[-/&])(\p{L})/gu, (_m, p, c) => p + c.toUpperCase()) + close;
  }).join(' ');
}

/** A B3 separa só renda fixa, cripto e fundos imobiliários; o resto é classificado pelo nome do índice. */
export function etfCategory(ticker: string, name: string, segment: Segment): string {
  if (segment === 'ETF-RF') return 'Renda Fixa';
  if (segment === 'ETF-FII') return 'Fundos Imobiliários';
  const n = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (segment === 'ETF-CRIPTO' || /bitcoin(?! treasury)/.test(n)) return 'Cripto';
  if (/\bouro\b|gold|prata|\bmilho\b|boi gordo/.test(n)) return 'Commodities';
  if (/dolar|cambial|realbrl|real brl/.test(n)) return 'Câmbio';
  if (/small ?caps?|smll|micro cap/.test(n) && !/s&p|russell/.test(n)) return 'Small Caps';
  if (/dividend|idiv/.test(n) && !/us |s&p 500|strategy/.test(n)) return 'Dividendos';
  const abroad = /s&p 500|s&p500|s&p smallcap|nasdaq|msci (us|china)|ftse|global|world|all countries|china|chinext|csi 300|argentina|\bus\b|russell|nyse|emerging|international|neos|rare earth|oil services|preferred|multi-thematic|semiconductor|morningstar (us|xt)/;
  const home = /nasdaq novo brazil|marketvector brazil|msci brazil|brasil/;
  return abroad.test(n) && !home.test(n) ? 'Internacional' : 'Renda Variável BR';
}

async function segment(typeFund: Segment) {
  const out: { acronym: string; fundName: string }[] = [];
  for (let pageNumber = 1; ; pageNumber++) {
    const q = Buffer.from(JSON.stringify({ language: 'pt-br', pageNumber, pageSize: 120, typeFund })).toString('base64');
    const res = await fetch(API + q, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`B3 ${res.status}`);
    const j = await res.json() as { page: { totalPages: number }; results: typeof out };
    out.push(...j.results);
    if (pageNumber >= j.page.totalPages) return out;
  }
}

/** Todos os ETFs da B3, com a razão social. */
export async function b3Funds() {
  const lists = await Promise.all(SEGMENTS.map(segment));
  return lists.flat().filter((f) => /^[A-Z0-9]{4}$/.test(f.acronym));
}

async function run() {
  const rows: [string, string, string][] = [];
  for (const s of SEGMENTS) for (const f of await segment(s)) {
    if (!/^[A-Z0-9]{4}$/.test(f.acronym)) continue;
    const ticker = f.acronym + '11', name = etfName(f.fundName);
    if (!rows.some((r) => r[0] === ticker)) rows.push([ticker, name, etfCategory(ticker, name, s)]);
  }
  if (rows.length < 200) throw new Error(`só ${rows.length} ETFs: lista da B3 incompleta, nada foi alterado`);
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const head = '// Gerado por backend/jobs/b3-etfs.ts a partir da lista de ETFs da B3. Não edite à mão.\n';
  const str = (s: string) => `'${s.replace(/'/g, "\\'")}'`;
  const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
  writeFileSync(at('../src/b3-etfs.ts'), `${head}export const B3_ETFS: readonly string[] = [\n${rows.map((r) => `  ${str(r[0])},`).join('\n')}\n];\n/** Renda fixa: oscila pouco, então um salto grande de um dia para o outro é erro da fonte. */\nexport const B3_BOND_ETFS: ReadonlySet<string> = new Set([\n${rows.filter((r) => r[2] === 'Renda Fixa').map((r) => `  ${str(r[0])},`).join('\n')}\n]);\n`);
  writeFileSync(at('../../frontend/src/data/b3Etfs.ts'), `${head}/** [código, nome, categoria] */\nexport const B3_ETF_LIST: readonly [string, string, string][] = [\n${rows.map((r) => `  [${r.map(str).join(', ')}],`).join('\n')}\n];\n`);
  console.log(`${rows.length} ETFs gravados`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) run().catch((e) => { console.error((e as Error).message); process.exit(1); });
