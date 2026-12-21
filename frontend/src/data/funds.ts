import { useSyncExternalStore } from 'react';
import type { Asset, FundAudience, FundCategory, FundInfo } from '../types';

/**
 * Catálogo de fundos de investimento. São fundos FICTÍCIOS: nomes com "Exemplo" e CNPJs inválidos
 * de propósito, para ninguém confundir com um produto real. Para usar fundos de verdade (ex.: dados
 * abertos da CVM), basta trocar a fonte em services/funds.ts mantendo o formato `FundInfo`.
 */
export const FUNDS: FundInfo[] = [
  { symbol: 'FI-LIQDI', name: 'Exemplo Liquidez DI', legalName: 'Exemplo Liquidez FIF Renda Fixa Referenciado DI', cnpj: '00.000.101/0001-00', manager: 'Gestora Exemplo',
    category: 'renda-fixa', anbima: 'Renda Fixa Duração Baixa Grau de Investimento', cvm: 'Renda Fixa', risk: 1, adminFee: 0.2, perfFee: 0, minInvestment: 100, redemptionDays: 0, netWorth: 4.82e9, holders: 128430 },
  { symbol: 'FI-CRED', name: 'Exemplo Crédito Privado', legalName: 'Exemplo Crédito Privado FIF Renda Fixa', cnpj: '00.000.102/0001-00', manager: 'Gestora Exemplo',
    category: 'renda-fixa', anbima: 'Renda Fixa Duração Livre Crédito Livre', cvm: 'Renda Fixa', risk: 2, adminFee: 0.5, perfFee: 0, minInvestment: 1000, redemptionDays: 31, netWorth: 1.94e9, holders: 36210 },
  { symbol: 'FI-INFLA', name: 'Exemplo Inflação', legalName: 'Exemplo Inflação FIF Renda Fixa', cnpj: '00.000.103/0001-00', manager: 'Gestora Exemplo',
    category: 'renda-fixa', anbima: 'Renda Fixa Indexados', cvm: 'Renda Fixa', risk: 3, adminFee: 0.35, perfFee: 0, minInvestment: 500, redemptionDays: 1, netWorth: 8.65e8, holders: 21870 },
  { symbol: 'FI-MACRO', name: 'Exemplo Macro', legalName: 'Exemplo Macro FIF Multimercado', cnpj: '00.000.104/0001-00', manager: 'Gestora Exemplo',
    category: 'multimercado', anbima: 'Multimercado Macro', cvm: 'Multimercado', risk: 3, adminFee: 2, perfFee: 20, benchmark: 'CDI', minInvestment: 5000, redemptionDays: 31, netWorth: 2.31e9, holders: 18940 },
  { symbol: 'FI-LONGS', name: 'Exemplo Long Short', legalName: 'Exemplo Long Short Neutro FIF Multimercado', cnpj: '00.000.105/0001-00', manager: 'Gestora Exemplo',
    category: 'multimercado', anbima: 'Multimercado Long and Short Neutro', cvm: 'Multimercado', risk: 3, adminFee: 2, perfFee: 20, benchmark: 'CDI', minInvestment: 1000, redemptionDays: 30, netWorth: 4.27e8, holders: 7315 },
  { symbol: 'FI-VALOR', name: 'Exemplo Ações Valor', legalName: 'Exemplo Valor FIF Ações', cnpj: '00.000.106/0001-00', manager: 'Gestora Exemplo',
    category: 'acoes', anbima: 'Ações Valor/Crescimento', cvm: 'Ações', risk: 4, adminFee: 2, perfFee: 20, benchmark: 'Ibovespa', minInvestment: 1000, redemptionDays: 32, netWorth: 1.12e9, holders: 24560 },
  { symbol: 'FI-SMALL', name: 'Exemplo Small Caps', legalName: 'Exemplo Small Caps FIF Ações', cnpj: '00.000.107/0001-00', manager: 'Gestora Exemplo',
    category: 'acoes', anbima: 'Ações Small Caps', cvm: 'Ações', risk: 5, adminFee: 2, perfFee: 20, benchmark: 'SMLL', minInvestment: 500, redemptionDays: 62, netWorth: 2.96e8, holders: 9180 },
  { symbol: 'FI-DOLAR', name: 'Exemplo Cambial Dólar', legalName: 'Exemplo Dólar FIF Cambial', cnpj: '00.000.108/0001-00', manager: 'Gestora Exemplo',
    category: 'cambial', anbima: 'Cambial', cvm: 'Cambial', risk: 4, adminFee: 0.8, perfFee: 0, minInvestment: 500, redemptionDays: 1, netWorth: 3.58e8, holders: 11420 },
];

export const FUND_CATEGORY_LABEL: Record<FundCategory, string> = {
  'renda-fixa': 'Renda Fixa', multimercado: 'Multimercado', acoes: 'Ações', cambial: 'Cambial',
  fidc: 'FIDC', fii: 'Imobiliário', fip: 'Participações', fiagro: 'Fiagro', outros: 'Outros',
};

export const AUDIENCE_LABEL: Record<FundAudience, string> = { geral: 'Público geral', qualificado: 'Investidor qualificado', profissional: 'Investidor profissional' };

export const RISK_LABEL: Record<NonNullable<FundInfo['risk']>, string> = { 1: 'Muito baixo', 2: 'Baixo', 3: 'Médio', 4: 'Alto', 5: 'Muito alto' };

/** Parâmetros do gerador de demonstração: [cota, volatilidade anual, retorno anual esperado]. */
const DEMO: Record<string, [base: number, vol: number, drift: number]> = {
  'FI-LIQDI': [3.418207, 0.001, 0.135], 'FI-CRED': [2.107654, 0.004, 0.147], 'FI-INFLA': [1.874392, 0.045, 0.112], 'FI-MACRO': [4.962118, 0.055, 0.128],
  'FI-LONGS': [2.339075, 0.04, 0.119], 'FI-VALOR': [5.721486, 0.19, 0.14], 'FI-SMALL': [1.483907, 0.25, 0.09], 'FI-DOLAR': [2.915663, 0.13, 0.04],
};

/** Os mesmos fundos como ativos da plataforma: busca, carteira, watchlist e comparador. O preço é a cota. */
export const BR_FUNDS: Asset[] = FUNDS.map((f) => {
  const [base, vol, drift] = DEMO[f.symbol];
  return {
    symbol: f.symbol, name: f.name, market: 'BR', cls: 'fund', unit: 'BRL', exchange: 'Fundo de investimento',
    sector: FUND_CATEGORY_LABEL[f.category], base, vol, drift, mcapB: (f.netWorth ?? 0) / 1e9, avgVol: 0, decimals: 6,
  };
});

const BY_SYMBOL = new Map(FUNDS.map((f) => [f.symbol, f]));

// ---------- fundos da CVM ----------
// São milhares: não ficam numa lista fixa. Chegam do backend aos poucos (página de fundos, busca,
// comparador) e ficam registrados aqui; o código do ativo é o CNPJ da classe, só com os dígitos.

const REAL = new Map<string, FundInfo>();
const REAL_ASSETS = new Map<string, Asset>();
const PLACEHOLDERS = new Map<string, Asset>();
let version = 0;
const listeners = new Set<() => void>();

/** Código de um fundo da CVM: CNPJ com 14 dígitos. */
export const isFundId = (symbol: string) => /^\d{14}$/.test(symbol);
export const formatCnpj = (id: string) => id.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

const asset = (symbol: string, name: string, sector: string | undefined, base: number, vol: number, netWorth = 0): Asset => ({
  symbol, name, market: 'BR', cls: 'fund', unit: 'BRL', exchange: 'Fundo de investimento', sector, base, vol, mcapB: netWorth / 1e9, avgVol: 0, decimals: 6,
});

export function registerFunds(xs: FundInfo[]) {
  if (!xs.length) return;
  for (const f of xs) {
    REAL.set(f.symbol, f);
    REAL_ASSETS.set(f.symbol, asset(f.symbol, f.name, FUND_CATEGORY_LABEL[f.category], f.quota ?? 1, (f.vol12m ?? 5) / 100, f.netWorth));
  }
  version++;
  listeners.forEach((l) => l());
}

export const registeredFunds = () => [...REAL.values()];
/** Avisa quem assina o registro sem registrar nada (ex.: um fundo pedido não existe). */
export const touchFunds = () => { version++; listeners.forEach((l) => l()); };
export const onFundsRegistered = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** Muda sempre que um fundo novo é registrado: componentes que mostram nomes de fundos assinam isto. */
export const useFundRegistry = () => useSyncExternalStore(onFundsRegistered, () => version);

/**
 * Ativo de um fundo da CVM. Antes de os dados chegarem, devolve um provisório com o CNPJ no nome,
 * para que links e comparações salvas continuem válidos enquanto carregam.
 */
export function fundAssetOf(symbol: string): Asset | undefined {
  if (!isFundId(symbol)) return undefined;
  const real = REAL_ASSETS.get(symbol);
  if (real) return real;
  let p = PLACEHOLDERS.get(symbol);
  if (!p) PLACEHOLDERS.set(symbol, (p = asset(symbol, 'Fundo ' + formatCnpj(symbol), undefined, 1, 0.05)));
  return p;
}

export const getFund = (symbol: string): FundInfo | undefined => REAL.get(symbol) ?? BY_SYMBOL.get(symbol);
