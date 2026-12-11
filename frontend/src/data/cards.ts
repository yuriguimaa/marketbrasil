/**
 * Linha de cartões XP Visa Infinite. Dados de referência (dez/2026), conferidos com material
 * público de assessoria; as condições podem mudar, por isso a página manda confirmar com a XP.
 */

export type CardFinish = 'graphite' | 'black' | 'metal';

export type CreditCard = {
  id: string;
  name: string;
  tier: string;
  finish: CardFinish;
  material: 'Plástico' | 'Metal';
  eligibility: string;
  investback: string;
  lounges: string;
  annualFee: string;
  /** Para quem o cartão faz mais sentido, em uma frase. */
  fit: string;
  highlights: string[];
  popular?: boolean;
};

export const XP_CARDS: CreditCard[] = [
  {
    id: 'one',
    name: 'XP Visa Infinite One',
    tier: 'Entrada premium',
    finish: 'graphite',
    material: 'Plástico',
    eligibility: 'R$ 5.000 a R$ 49.999 investidos',
    investback: '1% em todas as compras',
    lounges: '2 acessos por ano (DragonPass)',
    annualFee: 'Gratuita',
    fit: 'Quem está começando a concentrar os investimentos na XP e quer um Visa Infinite sem anuidade.',
    highlights: ['Investback de 1% direto no fundo', 'Benefícios Visa Infinite completos', 'Limite que cresce com os investimentos'],
  },
  {
    id: 'infinite',
    name: 'XP Visa Infinite',
    tier: 'Premium',
    finish: 'black',
    material: 'Plástico',
    eligibility: 'A partir de R$ 50.000 investidos',
    investback: '1% em todas as compras',
    lounges: '4 acessos por ano (DragonPass)',
    annualFee: 'Gratuita',
    fit: 'O equilíbrio da linha: o dobro de acessos a salas VIP, com a mesma anuidade zero.',
    highlights: ['4 acessos/ano a salas VIP', 'Investback de 1% em todas as compras', 'Até 6 adicionais com sala VIP'],
    popular: true,
  },
  {
    id: 'legacy',
    name: 'XP Legacy',
    tier: 'Ultra premium',
    finish: 'metal',
    material: 'Metal',
    eligibility: 'A partir de R$ 1.000.000 investidos',
    investback: 'Até 1,5% (até 5,3% em compras internacionais)',
    lounges: 'Ilimitado para o titular',
    annualFee: 'Gratuita',
    fit: 'Alto patrimônio que viaja com frequência: cartão de metal e salas VIP sem limite.',
    highlights: ['Cartão de metal', 'Investback até 1,5% (5,3% no exterior)', 'Salas VIP ilimitadas para o titular'],
  },
];

export const COMMON_BENEFITS = [
  'Anuidade gratuita em toda a linha',
  'Investback no Shopping XP de 2% ou mais',
  'Até 6 cartões adicionais com os mesmos acessos a salas VIP',
  'Limite de crédito dinâmico, ligado aos investimentos',
  'Seguro de emergência médica internacional',
  'Seguro para carro de locadora',
  'Visa Infinite Concierge 24h',
  'Proteção de preço (até 30 dias)',
  'Proteção de compra (até 45 dias)',
  'Garantia estendida original',
];

export type BankRow = { bank: string; recommended?: boolean; reward: string; annualFee: string; lounges: string; limit: string; audience: string };

export const BANK_COMPARISON: BankRow[] = [
  {
    bank: 'XP Investimentos', recommended: true,
    reward: 'Investback (cashback investido)', annualFee: 'Isenta (One e Infinite)',
    lounges: '2 a 4 acessos (DragonPass); ilimitado no Legacy', limit: 'Dinâmico, pelos investimentos',
    audience: 'Investidores que querem simplicidade e patrimônio',
  },
  {
    bank: 'Itaú Personnalité',
    reward: 'Pontos IUPP (milhas) ou cashback', annualFee: 'Isenta por gastos ou R$ 50 mil investidos',
    lounges: '2 acessos (DragonPass) + Salas Black', limit: 'Pré-definido pelo banco',
    audience: 'Quem valoriza atendimento e milhas',
  },
  {
    bank: 'Santander Select',
    reward: 'Pontos Esfera (milhas)', annualFee: 'Isenta por gastos ou pacote Select',
    lounges: '2 acessos a ilimitado (LoungeKey/Visa)', limit: 'Pré-definido pelo banco',
    audience: 'Quem foca em milhas e viagens',
  },
];
