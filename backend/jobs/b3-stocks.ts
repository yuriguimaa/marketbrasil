/**
 * Atualiza a lista de ações da B3 no código (Bolsa, busca, comparador e carteira).
 *   npm run stocks:list -w backend
 * Códigos e setores: formulário cadastral das companhias abertas (CVM, dados abertos), completado pela lista da brapi.
 * Entram as ações com negócio no último mês (Yahoo Finance). Quem já está na lista nunca sai sozinho, nem muda de nome:
 * senão a posição de quem tem a ação sumiria da carteira. O workflow "Ações da B3" roda isto nos dias úteis.
 * Grava backend/src/b3-stocks.ts (códigos e nomes) e frontend/src/data/b3Stocks.ts (código, nome e setor).
 */
import { appendFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { readCsv, shortName } from './cvm.js';

const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; MarketBrasil/0.1)' };
const TICKER = /^[A-Z][A-Z0-9]{3}(3|4|5|6|7|8|11)$/;
const SUFFIX: Record<string, string> = { 3: 'ON', 4: 'PN', 5: 'PNA', 6: 'PNB', 7: 'PNC', 8: 'PND', 11: 'Unit' };

/** Nome conhecido de cada empresa (as 4 letras do código). As que faltarem usam a razão social abreviada. */
const NAMES: Record<string, string> = Object.fromEntries(`AALR Alliança Saúde;ABCB Banco ABC Brasil;ABEV Ambev;AERI Aeris;AFLT Afluente Transmissão;AGRO BrasilAgro;AGXY AgroGalaxy;ALLD Allied;ALOS Allos;ALPA Alpargatas;ALPK Estapar;ALUP Alupar;AMAR Marisa;AMER Americanas;AMOB Automob;ANIM Ânima Educação;ARML Armac;ASAI Assaí;ATED Atom Educação;AUAU Petz Cobasi;AURE Auren Energia;AVLL Alphaville;AXIA Axia Energia (ex-Eletrobras);AZEV Azevedo & Travassos;AZTE Azevedo & Travassos Energia;AZUL Azul;AZZA Azzas 2154;B100 B100;B3SA B3;BALM Baumer;BAUH Excelsior Alimentos;BAZA Banco da Amazônia;BBAS Banco do Brasil;BBDC Bradesco;BBSE BB Seguridade;BDLL Bardella;BEEF Minerva;BEES Banestes;BGIP Banese;BHIA Casas Bahia;BIED Bioma Educação;BIOM Biomm;BLAU Blau Farmacêutica;BMEB Banco Mercantil;BMGB Banco BMG;BMIN Mercantil Investimentos;BMKS Monark;BMOB Bemobi;BNBR Banco do Nordeste;BOBR Bombril;BPAC BTG Pactual;BRAP Bradespar;BRAV Brava Energia;BRBI BR Partners;BRKM Braskem;BRSR Banrisul;BRST Brisanet;CALI Adolpho Lindenberg;CAMB Cambuci;CAML Camil;CASH Méliuz;CASN Casan;CBAV CBA;CBEE Ampla Energia;CCTY Belora RDVC City;CEAB C&A;CEBR CEB;CEDO Cedro Têxtil;CEEB Neoenergia Coelba;CEGR CEG;CGAS Comgás;CGRA Grazziotin;CLSC Celesc;CMIG Cemig;CMIN CSN Mineração;COCE Enel Ceará;COGN Cogna;CPFE CPFL Energia;CPLE Copel;CRPG Tronox Pigmentos;CSAN Cosan;CSED Cruzeiro do Sul Educacional;CSMG Copasa;CSNA CSN;CSUD CSU Digital;CTAX Contax;CTKA Karsten;CURY Cury;CVCB CVC;CXSE Caixa Seguridade;CYRE Cyrela;DASA Dasa;DESK Desktop;DEXP Dexxos;DIRR Direcional;DMVF D1000;DOHL Döhler;DOTZ Dotz;DTCY Dtcom;DXCO Dexco;EALT Altona;ECOM Economatica;ECOR EcoRodovias;EGIE Engie Brasil;EKTR Neoenergia Elektro;EMBJ Embraer;ENEV Eneva;ENGI Energisa;ENJU Enjoei;ENMT Energisa Mato Grosso;EPAR Embpar;EQPA Equatorial Pará;EQTL Equatorial;ESPA Espaçolaser;ESTR Estrela;ETER Eternit;EUCA Eucatex;EVEN Even;EZTC EZTec;FASA Fasa;FESA Ferbasa;FHER Fertilizantes Heringer;FIEI Fica Empreendimentos;FIQE Unifique;FLRY Fleury;FRAS Frasle Mobility;GEPA Rio Paranapanema Energia;GFSA Gafisa;GGBR Gerdau;GGPS GPS;GMAT Grupo Mateus;GOAU Metalúrgica Gerdau;GRND Grendene;GSHP General Shopping;HAGA Haga;HAPV Hapvida;HBOR Helbor;HBRE HBR Realty;HBSA Hidrovias do Brasil;HBTS Habitasul;HETA Hercules;HOOT Hotéis Othon;HYPE Hypera;IFCM Infracommerce;IGTI Iguatemi;INEP Inepar;INTB Intelbras;IRBR IRB Re;ISAE ISA Energia;ITSA Itaúsa;ITUB Itaú Unibanco;JALL Jalles Machado;JFEN João Fortes;JHSF JHSF;JSLG JSL;KEPL Kepler Weber;KLBN Klabin;LAND Terra Santa;LAVV Lavvi;LEVE Mahle Metal Leve;LIGT Light;LJQQ Quero-Quero;LOGG Log Commercial Properties;LOGN Log-In Logística;LPSB Lopes;LREN Lojas Renner;LUPA Lupatech;LUXM Trevisa;LWSA LWSA (Locaweb);MAPT Cemepe;MATD Mater Dei;MBRF MBRF (Marfrig e BRF);MDIA M. Dias Branco;MDNE Moura Dubeux;MEAL IMC;MELK Melnick;MGEL Mangels;MGLU Magazine Luiza;MILS Mills;MLAS Multilaser;MNDL Mundial;MNPR Minupar;MOTV Motiva (ex-CCR);MOVI Movida;MRVE MRV;MSPA Melhoramentos;MTRE Mitre Realty;MTSA Metisa;MULT Multiplan;MWET Wetzel;MYPK Iochpe-Maxion;NATU Natura;NEXP Nexpe;NORD Nordon;NUTR Nutriplant;OBTC OranjeBTC;OFSA Ourofino;ONCO Oncoclínicas;OPCT OceanPact;ORVR Orizon;OSXB OSX Brasil;PASS Compass;PATI Panatlântica;PCAR Pão de Açúcar (GPA);PDGR PDG Realty;PDTC Padtec;PEAB Aliança da Bahia;PETR Petrobras;PFRM Profarma;PGMN Pague Menos;PINE Banco Pine;PLAS Plascar;PLPL Plano & Plano;PMAM Paranapanema;PNVL Panvel;POMO Marcopolo;POSI Positivo Tecnologia;PRIO PRIO;PRNR Priner;PSSA Porto Seguro;PTBL Portobello;QUAL Qualicorp;RADL Raia Drogasil;RAIL Rumo;RANI Irani;RAPT Randoncorp;RCSL Recrusul;RDOR Rede D'Or;RECV PetroReconcavo;REDE Rede Energia;RENT Localiza;RIAA Riachuelo (Guararapes);RNEW Renova Energia;ROMI Romi;RPAD Alfa Holdings;RSID Rossi Residencial;RSUL Riosulense;RVEE Revee;SANB Santander Brasil;SAPR Sanepar;SAUD Bradsaúde;SBFG Grupo SBF (Centauro);SBSP Sabesp;SCAR São Carlos;SEER Ser Educacional;SEQL Sequoia Logística;SHUL Schulz;SIMH Simpar;SLCE SLC Agrícola;SMFT Smart Fit;SMTO São Martinho;SNSY Sansuy;SOJA Boa Safra;SOND Sondotécnica;SUZB Suzano;SYNE Syn;TAEE Taesa;TASA Taurus;TCSA Tecnisa;TECN Technos;TELB Telebras;TEND Tenda;TFCO Track & Field;TGMA Tegma;TIMS TIM;TOKY Grupo Toky;TOTS Totvs;TPIS Triunfo;TRIS Trisul;TTEN 3tentos;TUPY Tupy;TXRX Têxtil RenauxView;UCAS Unicasa;UGPA Ultrapar;UNIP Unipar;USIM Usiminas;VALE Vale;VAMO Vamos;VBBR Vibra Energia;VITT Vittia;VIVA Vivara;VIVR Viver;VIVT Telefônica Brasil (Vivo);VLID Valid;VSTE Veste;VTRU Vitru;VULC Vulcabras;VVEO Viveo;WDCN WDC Networks;WEGE WEG;WEST Westwing;WHRL Whirlpool;WIZC Wiz Co;WLMM WLM;YDUQ Yduqs`
  .split(';').map((x) => [x.slice(0, 4), x.slice(5)]));

/** Empresas cujo setor na CVM falta, é genérico ou não diz o que a empresa faz. */
const SECTOR_OF: Record<string, string> = Object.fromEntries(`BPAC Bancos;KLBN Papel e Celulose;CSNA Siderurgia e Metalurgia;CMIN Mineração;CEAB Varejo;MBRF Alimentos;OBTC Serviços Financeiros;WDCN Tecnologia;AMAR Varejo;EQPA Energia Elétrica;HAGA Siderurgia e Metalurgia;EPAR Bens Industriais;LUXM Transporte e Logística;NORD Bens Industriais;PLAS Bens Industriais;MAPT Holdings;FIEI Construção e Imóveis;ALOS Shoppings;IGTI Shoppings;MULT Shoppings;GSHP Shoppings;CSUD Tecnologia;DEXP Química;GGPS Serviços;OSXB Serviços;PEAB Holdings;SCAR Construção e Imóveis;SMFT Academias;RVEE Entretenimento;BMKS Bens de Consumo;ESTR Bens de Consumo;CSAN Petróleo e Gás;VBBR Petróleo e Gás;PASS Petróleo e Gás;CGAS Petróleo e Gás;CEGR Petróleo e Gás;INTB Tecnologia;RADL Saúde;PGMN Saúde;PNVL Saúde;DMVF Saúde;PFRM Saúde;VVEO Saúde;BLAU Saúde;BIOM Saúde;HYPE Saúde;OFSA Saúde;B3SA Serviços Financeiros;B100 Serviços Financeiros;ITSA Holdings;RPAD Serviços Financeiros;BOBR Bens de Consumo;NATU Bens de Consumo;OPCT Serviços;PRNR Serviços;MILS Locação;ARML Locação;VAMO Locação;MOVI Locação;RENT Locação;ALPK Serviços;MEAL Restaurantes;AGXY Agronegócio;SOJA Agronegócio;LAND Agronegócio;TTEN Agronegócio;HBTS Construção e Imóveis;FHER Agronegócio;ECOR Rodovias;MOTV Rodovias;TPIS Rodovias;AZUL Transporte Aéreo;EMBJ Bens Industriais;CASH Tecnologia;WHRL Bens de Consumo;UCAS Bens de Consumo;FASA Alimentos`
  .split(';').map((x) => [x.slice(0, 4), x.slice(5)]));

const SECTORS: [RegExp, string][] = [
  [/banco|intermedia[cç][aã]o financeira/i, 'Bancos'], [/segurador/i, 'Seguros'], [/energia el/i, 'Energia Elétrica'], [/saneamento/i, 'Saneamento'],
  [/petroqu/i, 'Química'], [/petr[oó]leo/i, 'Petróleo e Gás'], [/extra[cç][aã]o mineral/i, 'Mineração'], [/metalurgia/i, 'Siderurgia e Metalurgia'], [/papel|embalagens/i, 'Papel e Celulose'],
  [/const.*civil/i, 'Construção e Imóveis'], [/com[eé]rcio/i, 'Varejo'], [/t[eê]xtil/i, 'Vestuário e Calçados'], [/bebidas/i, 'Bebidas'], [/alimentos/i, 'Alimentos'], [/agricultura/i, 'Agronegócio'],
  [/servi[cç]os m[eé]dicos|farmac/i, 'Saúde'], [/educa/i, 'Educação'], [/telecom/i, 'Telecomunicações'], [/inform[aá]t/i, 'Tecnologia'], [/transporte/i, 'Transporte e Logística'],
  [/m[aá]q/i, 'Bens Industriais'], [/turismo/i, 'Turismo'],
];

export function stockName(ticker: string, legal: string): string {
  return `${NAMES[ticker.slice(0, 4)] ?? shortName(legal).replace(/\s*[-–]?\s*em recupera.*$/i, '').replace(/\s+S[./]?A\.?$/i, '')} ${SUFFIX[ticker.slice(4)]}`;
}
export function stockSector(ticker: string, cvm: string): string {
  return SECTOR_OF[ticker.slice(0, 4)] ?? SECTORS.find(([re]) => re.test(cvm))?.[1] ?? 'Outros';
}

interface Candidate { ticker: string; legal: string; sector: string }

async function candidates(): Promise<Candidate[]> {
  const get = async (url: string) => { const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r; };
  const brapi = async () => {
    const out: { stock: string; name: string; type: string }[] = [];
    for (let page = 1; ; page++) {
      const j = await (await get(`https://brapi.dev/api/quote/list?type=stock&limit=2000&page=${page}`)).json() as { stocks: typeof out; hasNextPage: boolean };
      out.push(...j.stocks);
      if (!j.hasNextPage) return out;
    }
  };
  const year = new Date().getFullYear();
  const fca = (y: number) => get(`https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/FCA/DADOS/fca_cia_aberta_${y}.zip`).then(async (r) => ({ y, zip: unzipSync(new Uint8Array(await r.arrayBuffer())) }));
  const [{ y, zip }, list] = await Promise.all([fca(year).catch(() => fca(year - 1)), brapi()]);
  const csv = (n: string) => readCsv(new TextDecoder('latin1').decode(zip[`fca_cia_aberta_${n}_${y}.csv`]));
  const sector = new Map<string, string>();
  for (const r of csv('geral')) sector.set(r('CNPJ_Companhia'), r('Setor_Atividade'));
  const out = new Map<string, Candidate>();
  const byRoot = new Map<string, Candidate>();
  for (const r of csv('valor_mobiliario')) {
    if (!/^(Ações|Units)/.test(r('Valor_Mobiliario')) || r('Data_Fim_Negociacao')) continue;
    for (const ticker of r('Codigo_Negociacao').toUpperCase().split(/[^A-Z0-9]+/)) {
      if (!TICKER.test(ticker)) continue;
      const c = { ticker, legal: r('Nome_Empresarial'), sector: sector.get(r('CNPJ_Companhia')) ?? '' };
      out.set(ticker, c); byRoot.set(ticker.slice(0, 4), c);
    }
  }
  // companhias que não preencheram o código no formulário; final 11 sem irmã na lista pode ser fundo, não unit
  for (const s of list) {
    const root = byRoot.get(s.stock.slice(0, 4));
    if (!TICKER.test(s.stock) || out.has(s.stock) || (s.stock.endsWith('11') && !root && !NAMES[s.stock.slice(0, 4)])) continue;
    out.set(s.stock, { ticker: s.stock, legal: root?.legal ?? s.name, sector: root?.sector ?? '' });
  }
  return [...out.values()];
}

/** Teve ao menos um negócio no último mês? */
async function traded(ticker: string): Promise<boolean> {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}.SA?range=1mo&interval=1d`, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
  if (r.status === 404) return false;
  if (!r.ok) throw new Error(`Yahoo ${r.status}`);
  const j = await r.json() as { chart?: { result?: { indicators?: { quote?: { volume?: (number | null)[]; close?: (number | null)[] }[] } }[] } };
  const q = j.chart?.result?.[0]?.indicators?.quote?.[0];
  return !!q?.volume?.some((v, i) => (v ?? 0) > 0 && q.close?.[i] != null);
}

export type StockRow = readonly [string, string, string];
/** Mais novidades que isto de uma vez é sinal de defeito na fonte, não de estreias na bolsa. */
const MAX_NEW = 25;

/** Junta as novas às que já estão no site, sem tirar nem renomear nenhuma. */
export function mergeStocks(current: readonly StockRow[], found: readonly StockRow[]): { rows: StockRow[]; added: StockRow[]; quiet: string[] } {
  const known = new Set(current.map((r) => r[0]));
  const seen = new Set(found.map((r) => r[0]));
  const added = found.filter((r) => !known.has(r[0]));
  if (added.length > MAX_NEW) throw new Error(`${added.length} ações novas de uma vez: confira a fonte antes de gravar`);
  return { rows: [...current, ...added].sort((a, b) => (a[0] < b[0] ? -1 : 1)), added, quiet: current.map((r) => r[0]).filter((s) => !seen.has(s)) };
}

export function writeLists(rows: readonly StockRow[]) {
  const head = '// Gerado por backend/jobs/b3-stocks.ts a partir dos dados abertos da CVM e da lista da brapi. Não edite à mão.\n';
  const str = (s: string) => `'${s.replace(/'/g, "\\'")}'`;
  const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
  writeFileSync(at('../src/b3-stocks.ts'), `${head}/** Código e nome. */\nexport const B3_STOCK_NAMES: Readonly<Record<string, string>> = {\n${rows.map((r) => `  ${r[0]}: ${str(r[1])},`).join('\n')}\n};\nexport const B3_STOCKS: readonly string[] = Object.keys(B3_STOCK_NAMES);\n`);
  writeFileSync(at('../../frontend/src/data/b3Stocks.ts'), `${head}/** [código, nome, setor] */\nexport const B3_STOCK_LIST: readonly [string, string, string][] = [\n${rows.map((r) => `  [${r.map(str).join(', ')}],`).join('\n')}\n];\n`);
}

async function run() {
  // fora da pasta do backend: caminho em variável, para o TypeScript não tentar compilar o frontend junto
  const listFile = new URL('../../frontend/src/data/b3Stocks.ts', import.meta.url).href;
  const { B3_STOCK_LIST: current } = await import(listFile) as { B3_STOCK_LIST: readonly StockRow[] };
  const all = await candidates();
  const found: StockRow[] = [];
  let i = 0, failed = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < all.length) {
      const c = all[i++];
      try { if (await traded(c.ticker).catch(() => traded(c.ticker))) found.push([c.ticker, stockName(c.ticker, c.legal), stockSector(c.ticker, c.sector)]); } catch { failed++; }
    }
  }));
  if (found.length < 300 || failed > 10) throw new Error(`${found.length} ações e ${failed} consultas com falha: lista incompleta, nada foi alterado`);
  const { rows, added, quiet } = mergeStocks(current, found);
  const report = [
    added.length ? `Ações novas: ${added.map((r) => `${r[0]} (${r[1]}, ${r[2]})`).join(', ')}` : 'Nenhuma ação nova.',
    `Sem negócio no último mês, mantidas na lista: ${quiet.join(', ') || 'nenhuma'}`,
  ].join('\n\n');
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
  if (!added.length) return;
  writeLists(rows);
  console.log(`${rows.length} ações na lista, de ${all.length} códigos (${failed} consultas com falha)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) run().catch((e) => { console.error((e as Error).message); process.exit(1); });
