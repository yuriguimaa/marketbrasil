import { describe, expect, it } from 'vitest';
import { getAsset } from '../data/universe';
import type { NewsItem } from '../types';
import { heldAssets } from './holdings';
import { classify, loadPortfolioNews, matchAssets, sampleProvider, selectNews, type PortfolioNewsProvider } from './portfolioNews';

const assets = ['PETR4', 'VALE3', 'BBAS3', 'HGLG11', 'FI-MACRO'].map((s) => getAsset(s)!);
const item = (title: string, over: Partial<NewsItem> = {}): NewsItem => ({ id: title, title, source: 'x', category: 'x', publishedAt: Date.now(), ...over });
const provider = (items: NewsItem[]): PortfolioNewsProvider => ({ id: 't', fetch: async () => items });

describe('matchAssets', () => {
  it('acha por código, marcação da fonte e nome completo', () => {
    expect(matchAssets(item('PETR4 sobe 2%'), assets)).toEqual(['PETR4']);
    expect(matchAssets(item('Mineradora em foco', { tickers: ['VALE3'] }), assets)).toEqual(['VALE3']);
    expect(matchAssets(item('Petrobras e Banco do Brasil lideram'), assets)).toEqual(['PETR4', 'BBAS3']);
  });
  it('não confunde palavras comuns nem nomes parciais', () => {
    expect(matchAssets(item('Vale a pena investir em banco?'), assets)).toEqual([]);
    expect(matchAssets(item('Banco Central mantém juros'), assets)).toEqual([]);
    expect(matchAssets(item('PETR40 não é um ativo'), assets)).toEqual([]);
  });
});

describe('classify', () => {
  it('reconhece o tipo pelo título', () => {
    expect(classify('Empresa divulga fato relevante')).toBe('fato');
    expect(classify('Petrobras aprova dividendos')).toBe('dividendos');
    expect(classify('Lucro cresce no 3T26')).toBe('resultado');
    expect(classify('Ação sobe forte')).toBe('mercado');
  });
});

describe('loadPortfolioNews', () => {
  it('só traz o que cita a carteira e sobrevive a uma fonte fora do ar', async () => {
    const broken: PortfolioNewsProvider = { id: 'b', fetch: async () => { throw new Error('fora do ar'); } };
    const out = await loadPortfolioNews(assets, [broken, provider([item('Petrobras sobe'), item('Dólar cai')])]);
    expect(out.map((n) => n.title)).toEqual(['Petrobras sobe']);
    expect(await loadPortfolioNews([], [provider([item('Petrobras sobe')])])).toEqual([]);
  });
  it('exemplos são sempre marcados e cobrem todos os ativos, inclusive fundos', async () => {
    const out = await loadPortfolioNews(assets, [sampleProvider]);
    expect(out.every((n) => n.demo && n.title.startsWith('Exemplo:'))).toBe(true);
    expect(new Set(out.flatMap((n) => n.matched))).toEqual(new Set(assets.map((a) => a.symbol)));
    expect(out.filter((n) => n.matched[0] === 'FI-MACRO').map((n) => n.kind)).toEqual(['captacao', 'gestao', 'comunicado']);
  });
});

describe('selectNews', () => {
  it('filtra por classe e ordena por data ou relevância', async () => {
    const now = Date.now();
    const out = await loadPortfolioNews(assets, [provider([
      item('Petrobras oscila', { publishedAt: now }),
      item('Petrobras divulga fato relevante', { publishedAt: now - 24 * 3600e3 }),
      item('HGLG11 em alta', { publishedAt: now - 3600e3 }),
    ])]);
    expect(selectNews(out, assets, 'fiis', 'recent').map((n) => n.title)).toEqual(['HGLG11 em alta']);
    expect(selectNews(out, assets, 'all', 'recent')[0].title).toBe('Petrobras oscila');
    expect(selectNews(out, assets, 'all', 'relevant')[0].title).toBe('Petrobras divulga fato relevante');
  });
});

describe('heldAssets', () => {
  it('ignora posições zeradas e símbolos desconhecidos', () => {
    const t = (symbol: string, side: 'buy' | 'sell', date: string) => ({ id: symbol + side, symbol, side, qty: 10, price: 1, date });
    const txs = [t('PETR4', 'buy', '2026-01-01'), t('PETR4', 'sell', '2026-02-01'), t('FI-MACRO', 'buy', '2026-01-01'), t('XXXX9', 'buy', '2026-01-01')];
    expect(heldAssets(txs).map((a) => a.symbol)).toEqual(['FI-MACRO']);
  });
});
