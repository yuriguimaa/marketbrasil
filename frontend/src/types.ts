export type Market = 'BR' | 'US' | 'CRYPTO';

export type AssetClass =
  | 'stock'
  | 'fii'
  | 'etf'
  | 'fund'
  | 'bdr'
  | 'index'
  | 'future'
  | 'reit'
  | 'crypto'
  | 'fx'
  | 'rate';

export type Unit = 'BRL' | 'USD' | 'PTS' | 'PCT';

export interface Asset {
  symbol: string;
  name: string;
  market: Market;
  cls: AssetClass;
  unit: Unit;
  exchange: string;
  sector?: string;
  /** Preço de referência usado apenas pelo gerador de dados de demonstração. */
  base: number;
  /** Volatilidade anual aproximada (demo). */
  vol: number;
  /** Retorno anual esperado (demo); sem ele, a tendência é sorteada. */
  drift?: number;
  /** Market cap de referência em bilhões (moeda do ativo) — demo. */
  mcapB?: number;
  /** Volume médio diário em unidades — demo. */
  avgVol?: number;
  decimals?: number;
  /** Só dados reais: sem cotação ou histórico, a tela fica vazia em vez de usar a demonstração. */
  realOnly?: boolean;
}

/** demo = dados fictícios; live = tempo real; delayed = atrasado (ex.: 15 min). */
export type DataSource = 'demo' | 'live' | 'delayed';

export interface Quote {
  symbol: string;
  price: number;
  prevClose: number;
  change: number;
  changePct: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  /** Volume financeiro (preço × volume) na moeda do ativo. */
  volumeFin: number;
  marketCap?: number;
  updatedAt: number;
  source: DataSource;
  provider?: string;
  delayMin?: number;
}

/** Dados de um ETF da B3: cadastro da CVM e rendimentos de 12 meses. */
export interface EtfInfo { cnpj?: string; netWorth?: number; netWorthDate?: string; manager?: string; administrator?: string; dy?: number }

export interface Fundamentals {
  pl?: number;
  pvp?: number;
  roe?: number;
  roic?: number;
  margemLiq?: number;
  dy?: number;
  divLiqEbitda?: number;
  evEbitda?: number;
  taxaAdm?: number;
  source: DataSource;
}

export interface Bar {
  time: number; // unix seconds (UTC)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Period = '1D' | '1S' | '1M' | '3M' | '6M' | '1A' | '5A' | 'MAX';

export interface History {
  symbol: string;
  period: Period;
  intraday: boolean;
  bars: Bar[];
  source: DataSource;
}

export interface NewsItem {
  id: string;
  title: string;
  summary?: string;
  url?: string;
  source: string;
  category: string;
  publishedAt: number;
  tickers?: string[];
  demo?: boolean;
}

/** Assunto de uma notícia da carteira. */
export type NewsKind = 'fato' | 'gestao' | 'captacao' | 'resultado' | 'dividendos' | 'comunicado' | 'mercado';

/** Notícia ligada a um ou mais ativos da carteira. */
export interface PortfolioNewsItem extends NewsItem {
  /** Ativos da carteira que a notícia cita. */
  matched: string[];
  kind: NewsKind;
  relevance: 'alta' | 'media' | 'baixa';
  /** Ordena "Mais relevantes": peso do tipo menos o envelhecimento. */
  score: number;
}

/** Demonstração: as quatro primeiras. Fundos da CVM trazem também FIDC, FII, FIP, Fiagro e outros. */
export type FundCategory = 'renda-fixa' | 'multimercado' | 'acoes' | 'cambial' | 'fidc' | 'fii' | 'fip' | 'fiagro' | 'outros';
export type FundAudience = 'geral' | 'qualificado' | 'profissional';

/**
 * Um fundo. Os de exemplo têm todos os campos; os da CVM (`live`) podem vir sem taxas, aplicação
 * mínima e prazo de resgate (só quem entrega o extrato anual informa) e nunca têm nota de risco.
 */
export interface FundInfo {
  symbol: string;
  name: string;
  legalName: string;
  cnpj: string;
  manager?: string;
  category: FundCategory;
  /** Classificação ANBIMA e classe CVM. */
  anbima?: string;
  cvm: string;
  risk?: 1 | 2 | 3 | 4 | 5;
  /** % ao ano sobre o patrimônio. */
  adminFee?: number;
  /** % sobre o que exceder o benchmark; 0 = não cobra. */
  perfFee?: number;
  benchmark?: string;
  minInvestment?: number;
  /** Dias entre o pedido e o pagamento do resgate (0 = D+0). */
  redemptionDays?: number;
  netWorth?: number;
  holders?: number;
  /** Só nos fundos da CVM. */
  live?: boolean;
  administrator?: string;
  audience?: FundAudience;
  /** Condomínio aberto: aceita aplicações e resgates a qualquer tempo. */
  open?: boolean;
  quota?: number;
  prevQuota?: number;
  /** Data da última cota (AAAA-MM-DD). */
  quotaDate?: string;
  firstDate?: string;
  returns?: FundReturns;
  vol12m?: number;
  /** Fundo distribuído pela XP (lista exportada do Hub da XP). */
  xp?: FundXp;
}

/** Dados que a XP mostra do fundo: nome na XP, nota de risco (0 a 100), aplicação mínima e prazos do resgate. */
export interface FundXp { name: string; risk?: number; minInvestment?: number; quotation?: string; settlement?: string }

/** Rentabilidade acumulada em %; vazio quando o fundo não tem histórico suficiente. */
export interface FundReturns { month?: number; year?: number; m12?: number; m24?: number }

export interface ProviderStatus {
  id: string;
  name: string;
  scope: string;
  enabled: boolean;
  note?: string;
}
