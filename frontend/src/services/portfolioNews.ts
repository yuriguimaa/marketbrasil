/**
 * Notícias da carteira. Cada fonte implementa `PortfolioNewsProvider`; a tela só conhece
 * `loadPortfolioNews`. Para plugar a fonte oficial de fatos relevantes (CVM/B3), crie um provider
 * e coloque-o em PROVIDERS no lugar de `sampleProvider`.
 */
import type { Asset, AssetClass, NewsItem, NewsKind, PortfolioNewsItem } from '../types';
import { api } from './api';

export interface PortfolioNewsProvider {
  id: string;
  /** Notícias sobre os ativos informados. `kind` é opcional: sem ele, o tipo sai do título. */
  fetch(assets: Asset[]): Promise<(NewsItem & { kind?: NewsKind })[]>;
}

export const KIND_LABEL: Record<NewsKind, string> = {
  fato: 'Fato Relevante', gestao: 'Mudança de Gestão', captacao: 'Captação', resultado: 'Resultado',
  dividendos: 'Dividendos', comunicado: 'Comunicado', mercado: 'Mercado',
};
const KIND_WEIGHT: Record<NewsKind, number> = { fato: 100, gestao: 90, captacao: 80, resultado: 75, dividendos: 70, comunicado: 50, mercado: 30 };
export const RELEVANCE_LABEL: Record<PortfolioNewsItem['relevance'], string> = { alta: 'Relevância alta', media: 'Relevância média', baixa: 'Relevância baixa' };

/** Tipo da notícia pelo título, quando a fonte não informa. */
export function classify(title: string): NewsKind {
  if (/fatos? relevantes?/i.test(title)) return 'fato';
  if (/dividendo|\bJCP\b|juros sobre (o )?capital|provento|rendimentos? por cota/i.test(title)) return 'dividendos';
  if (/balan[cç]o|lucro|preju[ií]zo|receita|ebitda|resultados? d|\b[1-4]T\d{2}\b/i.test(title)) return 'resultado';
  if (/comunicado|assembleia/i.test(title)) return 'comunicado';
  return 'mercado';
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (s: string) => new RegExp(`(^|[^\\p{L}\\d])${escape(s)}(?![\\p{L}\\d])`, 'u');
/** Nomes que também são palavras comuns: para eles valem só o código e a marcação da fonte. */
const AMBIGUOUS = new Set(['Vale', 'Meta', 'Visa', 'Azul', 'Light', 'Rumo', 'Even', 'Viver', 'Desktop', 'Mundial', 'Estrela', 'Compass', 'Natura', 'Valid', 'Hercules', 'Vamos', 'Tenda', 'Marisa', 'Positivo', 'Irani', 'Triunfo', 'Cury', 'Unit', 'B3']);
const NAMED: AssetClass[] = ['stock', 'bdr', 'fii', 'reit', 'crypto'];

/** "Petrobras PN" → "Petrobras"; "Apple BDR" → "Apple"; "NVIDIA Corp." → "NVIDIA". */
export const companyName = (a: Asset) => a.name.replace(/\s+\(.*?\)/, '').replace(/\s+(ON|PN[A-D]?|Unit|BDR|Inc\.?|Corp\.?|Co\.?)$/, '').trim();

/** Ativos da carteira citados na notícia: marcados pela fonte, pelo código ou pelo nome completo no título. */
export function matchAssets(n: NewsItem, assets: Asset[]): string[] {
  return assets.filter((a) => {
    if (n.tickers?.includes(a.symbol) || word(a.symbol).test(n.title)) return true;
    const name = companyName(a);
    return NAMED.includes(a.cls) && name.length > 2 && !AMBIGUOUS.has(name) && word(name).test(n.title);
  }).map((a) => a.symbol);
}

const HOUR = 3600e3;
/** Peso do tipo, menos até 60 pontos conforme a notícia envelhece (um ponto a cada 4 horas). */
const scoreOf = (kind: NewsKind, publishedAt: number, now: number) =>
  KIND_WEIGHT[kind] - Math.min(60, Math.max(0, (now - publishedAt) / HOUR) / 4);

const relevanceOf = (kind: NewsKind): PortfolioNewsItem['relevance'] =>
  KIND_WEIGHT[kind] >= 75 ? 'alta' : KIND_WEIGHT[kind] >= 50 ? 'media' : 'baixa';

/** Manchetes reais dos portais (RSS agregado pelo backend). */
const rssProvider: PortfolioNewsProvider = {
  id: 'rss',
  fetch: async () => (await api.news(undefined, 100))?.items ?? [],
};

/** [tipo, título, dias atrás]. Textos genéricos: não afirmam valor, data ou fato sobre a empresa. */
type Sample = [NewsKind, (name: string) => string, number];
const COMPANY: Sample[] = [
  ['fato', (n) => `${n} divulga fato relevante ao mercado`, 0.2],
  ['resultado', (n) => `${n} publica resultado do trimestre`, 2.4],
  ['dividendos', (n) => `${n} informa pagamento de dividendos`, 5.1],
];
const REAL_ESTATE: Sample[] = [
  ['dividendos', (n) => `${n} anuncia rendimento por cota do mês`, 0.5],
  ['comunicado', (n) => `${n} convoca assembleia de cotistas`, 3.2],
];
const SAMPLES: Partial<Record<AssetClass, Sample[]>> = {
  stock: COMPANY, bdr: COMPANY, fii: REAL_ESTATE, reit: REAL_ESTATE,
  etf: [['comunicado', (n) => `${n} atualiza a composição da carteira`, 1.6]],
  fund: [
    ['captacao', (n) => `${n} comunica fechamento para captação`, 0.4],
    ['gestao', (n) => `${n} informa mudança na equipe de gestão`, 2.1],
    ['comunicado', (n) => `${n} publica carta mensal aos cotistas`, 4.3],
  ],
  crypto: [['mercado', (n) => `${n} tem dia de oscilação no mercado`, 0.3]],
};

/** Exemplos para os comunicados que o RSS não cobre. Sempre com `demo: true` e "Exemplo:" no título. */
export const sampleProvider: PortfolioNewsProvider = {
  id: 'exemplos',
  fetch: async (assets) => {
    const now = Date.now();
    return assets.flatMap((a, i) => (SAMPLES[a.cls] ?? []).map(([kind, title, days], j) => ({
      id: `exemplo-${a.symbol}-${j}`,
      kind,
      title: 'Exemplo: ' + title(a.cls === 'fund' ? a.name.replace(/^Exemplo /, 'Fundo ') : companyName(a)),
      summary: 'Conteúdo de demonstração, sem relação com fatos reais.',
      source: 'Demonstração',
      category: KIND_LABEL[kind],
      publishedAt: Math.round(now - days * 24 * HOUR - i * 1.7 * HOUR),
      tickers: [a.symbol],
      demo: true,
    })));
  },
};

const PROVIDERS: PortfolioNewsProvider[] = [rssProvider, sampleProvider];

/** Junta as fontes e mantém só o que cita algum ativo da carteira. Uma fonte fora do ar não derruba as outras. */
export async function loadPortfolioNews(assets: Asset[], providers = PROVIDERS): Promise<PortfolioNewsItem[]> {
  if (!assets.length) return [];
  const now = Date.now();
  const res = await Promise.allSettled(providers.map((p) => p.fetch(assets)));
  const seen = new Set<string>();
  return res.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).flatMap((n) => {
    const matched = matchAssets(n, assets);
    if (!matched.length || seen.has(n.id)) return [];
    seen.add(n.id);
    const kind = n.kind ?? classify(n.title);
    return [{ ...n, kind, matched, relevance: relevanceOf(kind), score: scoreOf(kind, n.publishedAt, now) }];
  });
}

export type NewsGroup = 'all' | 'acoes' | 'fiis' | 'fundos' | 'etfs' | 'bdrs' | 'cripto';
export const NEWS_GROUPS: [NewsGroup, string, AssetClass[]][] = [
  ['acoes', 'Ações', ['stock']], ['fiis', 'FIIs', ['fii', 'reit']], ['fundos', 'Fundos', ['fund']],
  ['etfs', 'ETFs', ['etf']], ['bdrs', 'BDRs', ['bdr']], ['cripto', 'Cripto', ['crypto']],
];
export type NewsSort = 'recent' | 'relevant';

export function selectNews(items: PortfolioNewsItem[], assets: Asset[], group: NewsGroup, sort: NewsSort, samples = true): PortfolioNewsItem[] {
  const classes = NEWS_GROUPS.find(([id]) => id === group)?.[2];
  const inGroup = classes && new Set(assets.filter((a) => classes.includes(a.cls)).map((a) => a.symbol));
  return items
    .filter((n) => (samples || !n.demo) && (!inGroup || n.matched.some((s) => inGroup.has(s))))
    .sort((a, b) => (sort === 'relevant' ? b.score - a.score : 0) || b.publishedAt - a.publishedAt);
}
