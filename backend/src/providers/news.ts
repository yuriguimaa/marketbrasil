import { B3_STOCK_NAMES } from '../b3-stocks.js';
import { cached, getText } from '../cache.js';
import type { NewsItem } from '../types.js';

// Agregador de notícias: feeds RSS públicos de portais financeiros brasileiros.
const FEEDS = [
  { source: 'InfoMoney', url: 'https://www.infomoney.com.br/feed/' },
  { source: 'Money Times', url: 'https://www.moneytimes.com.br/feed/' },
  { source: 'E-Investidor', url: 'https://einvestidor.estadao.com.br/feed/' },
  { source: 'Exame Invest', url: 'https://exame.com/invest/feed/' },
  { source: 'Seu Dinheiro', url: 'https://www.seudinheiro.com/feed/' },
];

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&(\w+);/g, (m, e: string) => ENT[e] ?? m);
const strip = (s: string) => decode(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (xml: string, t: string) => { const m = xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return m ? m[1] : ''; };

const NAMES: Record<string, RegExp> = {
  PETR4: /petrobras/i, VALE3: /\bVale\b(?!-|\s+(a pena|mais|menos|tudo|lembrar|d[aeo]s?)\b)/, ITUB4: /ita[uú]/i, BBAS3: /banco do brasil/i, WEGE3: /\bweg\b/i,
  BBDC4: /bradesco/i, PRIO3: /\bprio\b/i, MGLU3: /magazine luiza|magalu/i, ABEV3: /ambev/i, B3SA3: /\bB3\b/,
  AXIA3: /eletrobras|\baxia\b/i, EMBJ3: /embraer/i, SUZB3: /suzano/i, JBSS32: /\bjbs\b/i, RENT3: /localiza/i,
  IBOV: /ibovespa/i, USDBRL: /d[oó]lar/i, SELIC: /selic|copom/i, BTC: /bitcoin/i, ETH: /ethereum/i,
  AAPL: /apple/i, NVDA: /nvidia/i, MSFT: /microsoft/i, TSLA: /tesla/i, AMZN: /amazon/i, META: /\bMeta\b(?!\s+(d[aeo]s?|fiscal|para)\b)/, GOOGL: /google|alphabet/i,
};

const CATS: [string, RegExp][] = [
  ['Cripto', /bitcoin|cripto|ethereum|blockchain|solana/i],
  ['FIIs', /\bFII|fundos? imobili|IFIX/i],
  ['Câmbio', /d[oó]lar|c[aâ]mbio|real se/i],
  ['Juros', /selic|copom|juros|tesouro|\bDI\b|renda fixa|cdi/i],
  ['Economia', /infla[cç][aã]o|ipca|\bpib\b|fiscal|governo|desemprego|economia|banco central/i],
  ['Internacional', /wall street|nasdaq|s&p|\bfed\b|\beua\b|estados unidos|china|europa/i],
  ['Mercado', /ibovespa|bolsa|a[cç][oõ]es|mercado/i],
  ['Empresas', /lucro|balan[cç]o|resultado|dividendo|JCP|receita|aquisi[cç][aã]o|\bipos?\b/i],
];

/** O título manda: o resumo costuma citar juros e dólar de passagem. Ibovespa no título é sempre Mercado. */
export function categoryOf(title: string, text: string): string {
  if (/ibovespa/i.test(title)) return 'Mercado';
  const find = (s: string) => CATS.find(([, re]) => re.test(s))?.[0];
  return find(title) ?? find(text) ?? 'Geral';
}

// Seções fora do tema mercado financeiro
const OFF_TOPIC = /\/(brasil|politica|esportes?|saude|entretenimento|lifestyle|cultura|celebridades)\//i;

function parse(xml: string, source: string, keep: (raw: string, title: string) => boolean = () => true): NewsItem[] {
  const items = xml.split(/<item[\s>]/i).slice(1).map((chunk) => chunk.split(/<\/item>/i)[0]);
  return items.filter((it) => keep(it, strip(tag(it, 'title')))).map((it) => {
    const title = strip(tag(it, 'title'));
    const link = strip(tag(it, 'link')) || strip(tag(it, 'guid'));
    let desc = strip(strip(tag(it, 'description')));
    if (/="|data-[a-z-]+=/.test(desc)) desc = (desc.split(/\/>|">/).pop() ?? '').trim();
    desc = desc.replace(/\s*The post .*$|\s*O post .*$/i, '').slice(0, 280);
    const pub = Date.parse(strip(tag(it, 'pubDate'))) || Date.now();
    const text = title + ' ' + desc;
    const tickers = new Set<string>((title.match(/\b[A-Z]{4}\d{1,2}\b/g) ?? []));
    for (const [sym, re] of Object.entries(NAMES)) if (re.test(title)) tickers.add(sym);
    const category = categoryOf(title, text);
    return { id: Buffer.from(link || title).toString('base64url').slice(-40), title, summary: desc, url: link.startsWith('http') ? link : undefined, source, category, publishedAt: pub, tickers: [...tickers] };
  }).filter((n) => n.title && !OFF_TOPIC.test(n.url ?? ''));
}

// ---------- Notícias de um ativo ----------

/** Páginas por assunto dos mesmos portais. A busca deles não é usada (o Money Times pede isso no robots.txt). */
const TOPICS: [string, (slug: string) => string][] = [
  ['InfoMoney', (s) => `https://www.infomoney.com.br/tudo-sobre/${s}/feed/`],
  ['Money Times', (s) => `https://www.moneytimes.com.br/tag/${s}/feed/`],
  ['Seu Dinheiro', (s) => `https://www.seudinheiro.com/tag/${s}/feed/`],
];
/** Nomes que os portais usam e que não saem do nome cadastrado (pelas 4 letras do código). */
const ALIASES: Record<string, string[]> = {
  ITUB: ['Itaú'], AXIA: ['Axia'], SANB: ['Santander'], RADL: ['RD Saúde'], MGLU: ['Magalu'], GOAU: ['Gerdau'], AUAU: ['Petz', 'Cobasi'], NATU: ['Natura'],
  AURE: ['Auren'], BRAV: ['Brava'], VBBR: ['Vibra'], ISAE: ['Isa Energia Brasil'], HBSA: ['Hidrovias'], ONCO: ['Oncoclínicas'], CPFE: ['CPFL'], EGIE: ['Engie'],
};
/** Ativos que não são ações da B3: assunto nos portais. */
const TOPIC_OF: Record<string, string[]> = {
  IBOV: ['ibovespa'], IFIX: ['ifix'], SMLL: ['small-caps'], USDBRL: ['dolar'], SELIC: ['selic'], CDI: ['cdi'], SPX: ['sp-500'], IXIC: ['nasdaq'], DJI: ['dow-jones'],
  BTC: ['bitcoin'], ETH: ['ethereum'], SOL: ['solana'], XRP: ['xrp'], JBSS32: ['jbs'],
  AAPL: ['apple'], MSFT: ['microsoft'], NVDA: ['nvidia'], AMZN: ['amazon'], META: ['meta'], GOOGL: ['google', 'alphabet'], TSLA: ['tesla'],
  AAPL34: ['apple'], MSFT34: ['microsoft'], NVDC34: ['nvidia'], AMZO34: ['amazon'], M1TA34: ['meta'], GOGL34: ['google', 'alphabet'], TSLA34: ['tesla'],
};
export const slugOf = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'e').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** "Pão de Açúcar (GPA) ON" → ["Pão de Açúcar", "GPA"]; "Axia Energia (ex-Eletrobras) ON" → ["Axia Energia", "Eletrobras"]. */
export function companyNames(symbol: string): string[] {
  const full = B3_STOCK_NAMES[symbol];
  if (!full) return [];
  const name = full.replace(/ (ON|PN[A-D]?|Unit)$/, '');
  const inside = name.match(/\((.*?)\)/)?.[1].replace(/^ex-/, '').split(' e ') ?? [];
  return [...new Set([...(ALIASES[symbol.slice(0, 4)] ?? []), name.replace(/\s*\(.*?\)/, ''), ...inside])];
}
const wordRe = (s: string) => new RegExp(`(^|[^\\p{L}\\d])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`, 'u');

/**
 * Filtro de um feed por assunto. O assunto pode ser outra coisa com o mesmo nome (Mundial, Estrela, Azul): vale a notícia que
 * cita o código da empresa em qualquer parte ou, se o feed é mesmo da empresa (alguma cita o código), a que traz o nome no título.
 */
export function topicFilter(symbol: string, names: string[], xml: string): (raw: string, title: string) => boolean {
  const code = new RegExp(`\\b${symbol.slice(0, 4)}\\d{1,2}\\b`);
  const about = code.test(xml);
  const named = names.map(wordRe);
  return (raw, title) => code.test(raw) || (about && named.some((re) => re.test(title)));
}

const MAX_AGE = 180 * 86_400_000;
const byDate = (items: NewsItem[]) => {
  const seen = new Set<string>();
  return items.sort((a, b) => b.publishedAt - a.publishedAt).filter((n) => { const k = n.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
};

export const news = {
  id: 'rss', name: 'Notícias (RSS)', scope: FEEDS.map((f) => f.source).join(', '),
  enabled: () => true,
  note: 'Feeds públicos; links abrem no site original.',

  /** Notícias de um ativo: páginas por assunto dos portais, mais as manchetes gerais que o citam. `partial`: algum portal falhou. */
  async about(symbol: string, limit = 20): Promise<{ items: NewsItem[]; updatedAt: number; partial: boolean }> {
    return cached(`news:about:${symbol}`, 10 * 60_000, async () => {
      const names = companyNames(symbol);
      const slugs = names.length ? [...new Set(names.map(slugOf))].slice(0, 3) : TOPIC_OF[symbol] ?? (/\d{2}$/.test(symbol) ? [symbol.toLowerCase()] : []);
      let partial = false;
      const jobs = slugs.flatMap((slug) => TOPICS.map(async ([source, url]) => {
        try {
          const xml = await getText(url(slug), 7000);
          return parse(xml, source, names.length ? topicFilter(symbol, names, xml) : undefined);
        } catch (e) {
          if (!/^404\b/.test((e as Error).message)) partial = true; // 404: o portal não tem página para o assunto
          return [];
        }
      }));
      const named = names.filter((n) => n.length > 3 && n.includes(' ')).map(wordRe);
      const general = this.list({ limit: 200 }).then((r) => r.items.filter((n) =>
        n.tickers.some((t) => t === symbol || (names.length > 0 && t.slice(0, 4) === symbol.slice(0, 4))) || named.some((re) => re.test(n.title))), () => [] as NewsItem[]);
      const items = byDate((await Promise.all([...jobs, general])).flat()).filter((n) => Date.now() - n.publishedAt < MAX_AGE);
      if (!items.length && partial) throw new Error('portais fora do ar');
      return { items: items.slice(0, limit), updatedAt: Date.now(), partial };
    });
  },

  async list({ q, limit = 40 }: { q?: string; limit?: number } = {}): Promise<{ items: NewsItem[]; updatedAt: number }> {
    const all = await cached('news:all', 5 * 60_000, async () => {
      const res = await Promise.allSettled(FEEDS.map((f) => getText(f.url, 10000).then((x) => parse(x, f.source))));
      const items = res.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      const seen = new Set<string>();
      return items.filter((n) => { const k = n.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
        .sort((a, b) => b.publishedAt - a.publishedAt);
    });
    let items = all;
    if (q) {
      const Q = q.toUpperCase();
      items = all.filter((n) => n.tickers.includes(Q) || n.title.toUpperCase().includes(Q));
    }
    return { items: items.slice(0, limit), updatedAt: Date.now() };
  },
};
