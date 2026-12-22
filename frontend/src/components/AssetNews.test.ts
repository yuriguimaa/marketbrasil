import { describe, expect, it } from 'vitest';
import { getAsset } from '../data/universe';
import { mergeNews } from '../services/assetNews';
import type { NewsItem } from '../types';
import { searchedAsset } from './MarketExplorer';

const n = (url: string, publishedAt: number): NewsItem => ({ id: url, title: url, url, source: 'X', category: 'Empresas', publishedAt });
const assets = (...s: string[]) => s.map((x) => getAsset(x)!);

describe('notícias dos ativos', () => {
  it('a mesma notícia de dois ativos aparece uma vez, com os dois códigos, da mais nova para a mais antiga', () => {
    const r = mergeNews([['PETR4', [n('a', 1), n('b', 3)]], ['VALE3', [n('a', 1), n('c', 2)]]]);
    expect(r.map((x) => [x.url, x.about])).toEqual([['b', ['PETR4']], ['c', ['VALE3']], ['a', ['PETR4', 'VALE3']]]);
  });

  it('na Bolsa, acha o papel procurado só quando a busca aponta para uma empresa', () => {
    const vol = (a: { symbol: string }) => (a.symbol === 'PETR4' ? 2 : 1);
    expect(searchedAsset('petrobras', assets('PETR3', 'PETR4'), vol)).toBe('PETR4');
    expect(searchedAsset('petr3', assets('PETR3'), vol)).toBe('PETR3');
    expect(searchedAsset('banco', assets('BBAS3', 'ABCB4'), vol)).toBeUndefined();
    expect(searchedAsset('pe', assets('PETR4'), vol)).toBeUndefined();
    expect(searchedAsset('xyz', [], vol)).toBeUndefined();
  });
});
