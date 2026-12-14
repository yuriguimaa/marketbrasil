/**
 * Conteúdo de referência da Área de Investimentos (levantado em dezembro de 2026).
 * Condições de produtos mudam sem aviso: a página sempre pede confirmação com a instituição.
 */

export type ReserveProduct = { bank: string; product: string; yield: string; cap: string; rules: string; top?: boolean };

export const RESERVES: ReserveProduct[] = [
  { bank: 'Mercado Pago', product: 'Cofrinhos', yield: 'Até 140% do CDI', cap: 'R$ 10.000', top: true,
    rules: '140% na promoção Meli+, 120% para clientes Meli+ e 115% para os demais. O que passa do teto rende 100% do CDI.' },
  { bank: 'Nubank', product: 'Caixinha Turbo', yield: '115% a 120% do CDI', cap: 'R$ 5.000',
    rules: '120% para clientes Ultravioleta, NuCel ou Nubank+. 115% para quem movimenta ao menos R$ 900 por mês.' },
  { bank: 'Inter', product: 'Meu Porquinho', yield: '80% a 100% do CDI', cap: 'Sem limite',
    rules: 'Porquinho "Dia a Dia" rende 80% e "Objetivos" rende 100%. A versão em LCI rende até 114%, isenta de IR.' },
  { bank: 'C6 Bank', product: 'Limite Garantido', yield: '102% do CDI', cap: 'R$ 200.000',
    rules: 'O valor aplicado vira limite no cartão de crédito. Liquidez diária em D+2.' },
  { bank: 'Sicredi', product: 'CDB Liquidez Diária', yield: '95% a 100% do CDI', cap: 'Variável',
    rules: 'Depende da negociação com a cooperativa e do volume aplicado.' },
  { bank: 'Poupança', product: 'Caderneta', yield: '70% da Selic + TR', cap: 'Sem limite',
    rules: 'Com a Selic acima de 8,5% a.a., rende 0,5% a.m. + TR. Isenta de IR para pessoa física; só rende no aniversário mensal do depósito.' },
];

export const REPO_FACTS: [string, string][] = [
  ['Isenta de IOF', 'Sem IOF mesmo em resgates de poucos dias.'],
  ['Risco XP', 'A XP garante a recompra do título. Não tem cobertura do FGC.'],
  ['Mínimo de R$ 1.000', 'Disponível para clientes PJ por meio do assessor.'],
  ['Curtíssimo prazo', 'Em poucos dias úteis supera o CDB a 100% do CDI, que paga IOF.'],
];

export const REPO_HOW: string[] = [
  'Lastro em crédito privado (debêntures, CRIs, CRAs) ou letras financeiras da carteira da XP.',
  'O risco é da XP, que garante a recompra, e não do emissor do lastro.',
  'Liquidez diária: dá para resgatar a qualquer momento.',
  'Rentabilidade típica de 60% do CDI para prazos de até 10 dias úteis.',
  'IR de 22,5% sobre o rendimento, a alíquota da tabela regressiva no curtíssimo prazo.',
  'Se houver evento no lastro (assembleia, juros, amortização), o resgate é compulsório, com rendimento até a data.',
];

/** Valor de mercado em trilhões de US$ (Chartbook XP International, dez/2024; valores aproximados). */
export const MARKET_CAP_COMPANIES: [string, number, boolean?][] = [
  ['Apple', 3.77], ['NVIDIA', 3.29], ['Microsoft', 3.15], ['Alphabet', 2.31], ['Amazon', 2.3],
  ['Ibovespa inteiro', 0.65, true], ['Petrobras', 0.077, true], ['Itaú', 0.048, true], ['Vale', 0.038, true], ['WEG', 0.038, true], ['Ambev', 0.029, true],
];

/** Capitalização das bolsas por país, em trilhões de US$ (aproximado). */
export const MARKET_CAP_COUNTRIES: [string, number, boolean?][] = [
  ['EUA', 42.1], ['China', 11.2], ['Japão', 6.4], ['Índia', 4.3], ['França', 3.1], ['Reino Unido', 3.0], ['Arábia Saudita', 2.8],
  ['Canadá', 2.5], ['Alemanha', 2.2], ['Taiwan', 2.0], ['Suíça', 1.9], ['Coreia do Sul', 1.8], ['Austrália', 1.6], ['Holanda', 1.1], ['Brasil', 0.68, true],
];

export const SAME_RATING: [string, string, string][] = [
  ['Brasil', 'BB', 'Ba1'], ['Geórgia', 'BB', 'Ba2'], ['Rep. Dominicana', 'BB', 'Ba3'], ['Guatemala', 'BB', 'Ba1'],
];

/** Preço de lançamento do iPhone, a cada dois anos (aproximado). */
export const IPHONE_PRICES: { year: number; usd: number; brl: number }[] = [
  { year: 2008, usd: 499, brl: 2840 }, { year: 2010, usd: 649, brl: 2030 }, { year: 2012, usd: 649, brl: 2840 },
  { year: 2014, usd: 649, brl: 3240 }, { year: 2016, usd: 649, brl: 3540 }, { year: 2018, usd: 749, brl: 5260 },
  { year: 2020, usd: 799, brl: 8100 }, { year: 2022, usd: 799, brl: 7690 }, { year: 2024, usd: 799, brl: 7900 },
];

/** Variação acumulada de moedas contra o dólar em 10 anos, em %. */
export const CURRENCIES_VS_USD: [string, number, boolean?][] = [
  ['DXY', 20], ['BBDXY', 15], ['CHF', 10], ['SGD', -3], ['EUR', -15], ['CNH', -15], ['CAD', -19], ['GBP', -20], ['AUD', -23],
  ['JPY', -24], ['INR', -25], ['MXN', -27], ['SEK', -29], ['NOK', -34], ['ZAR', -39], ['CLP', -39], ['COP', -46], ['BRL', -57, true],
];

/** Retorno acumulado em 10 anos, em reais, em %. */
export const RETURNS_10Y_BRL: [string, number, boolean?][] = [
  ['Nasdaq (em R$)', 457], ['S&P 500 (em R$)', 368], ['Dólar + 5% a.a.', 268], ['IPCA + 6% a.a.', 206], ['12% a.a.', 202],
  ['120% do CDI', 181, true], ['Multimercados', 153, true], ['100% do CDI', 137, true], ['Dólar (USD/BRL)', 128], ['IFIX', 125, true],
];

/** Estudo FGV: exposição internacional mínima para preservar o poder de compra, por faixa de renda. */
export const FGV_EXPOSURE: [string, number][] = [
  ['Renda alta', 16.83], ['Renda média-alta', 18], ['Renda média', 15.75], ['Renda média-baixa', 16.06], ['Renda baixa', 17.02], ['Renda muito baixa', 17.08],
];

export const QUARTER = {
  name: 'Quarter Precatórios FIC FIF',
  summary: 'Fundo de renda fixa estruturada que compra precatórios federais de vencimento curto, escalonados para que haja créditos vencendo todo mês.',
  stats: [
    ['Retorno acumulado', '27,03%', 'desde out/2024'],
    ['Rentabilidade 2025', '19,72%', '137,80% do CDI'],
    ['% do CDI em 12 meses', '≈ 138%', 'média histórica'],
    ['Meses positivos', '18 de 18', 'nenhum mês negativo'],
  ] as [string, string, string][],
  concepts: [
    ['Dívida judicial reconhecida', 'Precatório é a ordem de pagamento que o Judiciário emite quando a União, um estado ou um município perde uma ação definitiva. É um crédito certo, líquido e exigível.'],
    ['Devedor é o poder público', 'O pagamento sai do orçamento público. O fundo opera só precatórios federais, que têm regra constitucional de pagamento.'],
    ['O deságio é o retorno', 'O fundo compra o crédito do beneficiário abaixo do valor de face. Quando o precatório é pago, a diferença vira retorno para o cotista.'],
  ] as [string, string][],
  steps: [
    ['Compra com deságio', 'Originação direta de precatórios federais, com análise jurídica e financeira de cada crédito.'],
    ['Prazo máximo de 2 anos', 'O gestor limita o vencimento dos ativos para reduzir a incerteza fiscal.'],
    ['Vencimentos todo mês', 'A carteira é escalonada para receber pagamentos em todos os meses e reinvestir sem parar.'],
  ] as [string, string][],
  /** Rentabilidade mensal de 2025: [mês, fundo %, % do CDI]. */
  monthly: [
    ['jan', 1.39, 138.11], ['fev', 1.36, 138.0], ['mar', 1.33, 138.19], ['abr', 1.44, 136.35], ['mai', 1.54, 135.35], ['jun', 1.47, 133.85],
    ['jul', 1.73, 135.37], ['ago', 1.57, 135.13], ['set', 1.65, 134.9], ['out', 1.66, 130.49], ['nov', 1.38, 131.32], ['dez', 1.62, 132.66],
  ] as [string, number, number][],
  sheet: [
    ['Gestão', 'Quarter Investimentos'], ['Administração e custódia', 'Banco Daycoval'], ['Taxa de administração', '0,50% a.a.'],
    ['Taxa de performance', 'Não há'], ['Benchmark', 'CDI'], ['Público-alvo', 'Investidores profissionais'],
    ['Aplicação mínima', 'R$ 10.000,00'], ['Saldo mínimo', 'R$ 5.000,00'], ['Cotização da aplicação', 'D+0 (até 14h)'],
    ['Cotização do resgate', 'D+120'], ['Pagamento do resgate', 'D+5 após a cotização'], ['Início do fundo', '10/10/2024'],
  ] as [string, string][],
  source: 'Lâmina oficial da Quarter Investimentos (fev/2026) e Mais Retorno.',
};
