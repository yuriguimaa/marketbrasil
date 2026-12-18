import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FundTable } from '../components/funds/FundTable';
import { MAX_ASSETS } from '../components/compare/model';
import { Panel, Tabs } from '../components/ui';
import { FUND_CATEGORY_LABEL, RISK_LABEL } from '../data/funds';
import { usePageMeta } from '../lib/pageMeta';
import { fundSource, queryFunds, type FundFilters, type FundSort, type FundSortKey } from '../services/funds';
import type { FundCategory } from '../types';

const EMPTY: FundFilters = { q: '', category: '', risk: '', liquidity: '' };
const SORTS: [FundSortKey, 1 | -1, string][] = [
  ['netWorth', -1, 'Maior patrimônio'], ['holders', -1, 'Mais cotistas'], ['month', -1, 'Maior retorno no mês'], ['year', -1, 'Maior retorno no ano'], ['m12', -1, 'Maior retorno em 12M'], ['m24', -1, 'Maior retorno em 24M'],
  ['adminFee', 1, 'Menor taxa de administração'], ['perfFee', 1, 'Menor taxa de performance'], ['minInvestment', 1, 'Menor aplicação mínima'],
  ['redemptionDays', 1, 'Resgate mais rápido'], ['risk', 1, 'Menor risco'], ['name', 1, 'Nome (A–Z)'],
];
/** Colunas em que clicar primeiro mostra o menor valor. */
const ASCENDING: FundSortKey[] = ['name', 'risk', 'adminFee', 'perfFee', 'minInvestment', 'redemptionDays'];

export default function Funds() {
  usePageMeta('Fundos de Investimento', 'Fundos de renda fixa, multimercado, ações e cambial: rentabilidade, taxas, risco, aplicação mínima, prazo de resgate e patrimônio.');
  const [filters, setFilters] = useState(EMPTY);
  const [sort, setSort] = useState<FundSort>({ key: 'netWorth', dir: -1 });
  const [selected, setSelected] = useState<string[]>([]);
  const all = fundSource.list();
  const rows = useMemo(() => queryFunds(filters, sort), [filters, sort]);
  const set = (p: Partial<FundFilters>) => setFilters((f) => ({ ...f, ...p }));
  const dirty = !!(filters.q || filters.risk || filters.liquidity);
  const sortId = `${sort.key}:${sort.dir}`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Fundos de Investimento</h1>
          <div className="sub">Renda fixa, multimercado, ações e cambial · rentabilidade, taxas e prazo de resgate</div>
        </div>
      </div>
      {fundSource.source === 'demo' && (
        <div className="notice"><b>Fundos de exemplo</b><span>Os fundos, CNPJs e números desta página são fictícios e mostram como a seção funciona, até uma fonte oficial ser conectada.</span></div>
      )}
      <Panel flush foot={`${rows.length} de ${all.length} fundos · rentabilidade líquida de taxas, antes do imposto · conteúdo informativo, não é recomendação`}>
        <div style={{ padding: '0 14px' }}>
          <Tabs<FundCategory | ''> value={filters.category} onChange={(category) => set({ category })}
            options={[['', 'Todos', all.length], ...(Object.entries(FUND_CATEGORY_LABEL) as [FundCategory, string][]).map(([id, l]) => [id, l, all.filter((f) => f.category === id).length] as [FundCategory, string, number])]} />
          <div className="filters fund-filters">
            <input className="input" placeholder="Nome, classificação ou CNPJ" value={filters.q} onChange={(e) => set({ q: e.target.value })} aria-label="Buscar fundo" />
            <select className="select" value={filters.risk} onChange={(e) => set({ risk: e.target.value })} aria-label="Nível de risco">
              <option value="">Qualquer risco</option>
              {Object.entries(RISK_LABEL).map(([id, l]) => <option key={id} value={id}>Risco {l.toLowerCase()}</option>)}
            </select>
            <select className="select" value={filters.liquidity} onChange={(e) => set({ liquidity: e.target.value })} aria-label="Prazo de resgate">
              <option value="">Qualquer resgate</option>
              <option value="0">Resgate em D+0</option>
              <option value="1">Resgate até D+1</option>
              <option value="31">Resgate até D+31</option>
            </select>
            <select className="select" value={SORTS.some(([k, d]) => `${k}:${d}` === sortId) ? sortId : ''} aria-label="Ordenar por"
              onChange={(e) => { const s = SORTS.find(([k, d]) => `${k}:${d}` === e.target.value); if (s) setSort({ key: s[0], dir: s[1] }); }}>
              <option value="" disabled hidden>Ordem da tabela</option>
              {SORTS.map(([k, d, l]) => <option key={k} value={`${k}:${d}`}>{l}</option>)}
            </select>
            {dirty && <button className="btn ghost sm" onClick={() => setFilters({ ...EMPTY, category: filters.category })}>Limpar filtros</button>}
          </div>
        </div>
        <FundTable rows={rows} sort={sort} selected={selected} full={selected.length >= MAX_ASSETS}
          onSort={(key) => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : ASCENDING.includes(key) ? 1 : -1 }))}
          onToggle={(s) => setSelected((xs) => (xs.includes(s) ? xs.filter((x) => x !== s) : [...xs, s]))} />
      </Panel>
      {selected.length > 0 && (
        <div className="fund-compare" role="region" aria-label="Fundos selecionados">
          <span>{selected.length} {selected.length === 1 ? 'fundo selecionado' : 'fundos selecionados'}<span className="dim"> · até {MAX_ASSETS}</span></span>
          <button className="btn ghost sm" onClick={() => setSelected([])}>Limpar</button>
          <Link className="btn primary sm" to={'/comparador?ativos=' + selected.join(',')}>Comparar</Link>
        </div>
      )}
    </>
  );
}
