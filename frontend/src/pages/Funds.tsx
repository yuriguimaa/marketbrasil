import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FundTable } from '../components/funds/FundTable';
import { MAX_ASSETS } from '../components/compare/model';
import { Panel, Tabs } from '../components/ui';
import { AUDIENCE_LABEL, FUND_CATEGORY_LABEL, RISK_LABEL } from '../data/funds';
import { num } from '../lib/format';
import { usePageMeta } from '../lib/pageMeta';
import { FUND_PAGE, searchFunds, type FundFilters, type FundPage, type FundSort, type FundSortKey } from '../services/funds';
import type { FundAudience, FundCategory } from '../types';

const EMPTY: FundFilters = { q: '', category: '', risk: '', liquidity: '', audience: '', xp: false };
const SORTS: [FundSortKey, 1 | -1, string][] = [
  ['netWorth', -1, 'Maior patrimônio'], ['holders', -1, 'Mais cotistas'], ['month', -1, 'Maior retorno no mês'], ['year', -1, 'Maior retorno no ano'], ['m12', -1, 'Maior retorno em 12M'], ['m24', -1, 'Maior retorno em 24M'],
  ['adminFee', 1, 'Menor taxa de administração'], ['perfFee', 1, 'Menor taxa de performance'], ['minInvestment', 1, 'Menor aplicação mínima'],
  ['redemptionDays', 1, 'Resgate mais rápido'], ['risk', 1, 'Menor risco'], ['xpRisk', 1, 'Menor risco XP'], ['name', 1, 'Nome (A–Z)'],
];
/** Colunas em que clicar primeiro mostra o menor valor. */
const ASCENDING: FundSortKey[] = ['name', 'risk', 'xpRisk', 'adminFee', 'perfFee', 'minInvestment', 'redemptionDays'];
const dateBR = (iso?: string) => (iso ? iso.split('-').reverse().join('/') : '');

export default function Funds() {
  usePageMeta('Fundos de Investimento', 'Todos os fundos de investimento da CVM e os disponíveis na XP: rentabilidade, taxas, risco, aplicação mínima, prazo de resgate, patrimônio e cotistas, com comparador.');
  const [filters, setFilters] = useState(EMPTY);
  const [sort, setSort] = useState<FundSort>({ key: 'netWorth', dir: -1 });
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState<FundPage | null>(null);
  const [state, setState] = useState<'loading' | 'more' | 'ready' | 'error'>('loading');
  // a busca espera a pessoa parar de digitar; os outros filtros valem na hora
  const [q, setQ] = useState('');
  useEffect(() => { const t = setTimeout(() => setFilters((f) => (f.q === q ? f : { ...f, q })), 300); return () => clearTimeout(t); }, [q]);

  const req = useRef(0);
  useEffect(() => {
    const id = ++req.current;
    setState('loading');
    searchFunds(filters, sort).then((p) => { if (id === req.current) { setPage(p); setState('ready'); } }, () => { if (id === req.current) setState('error'); });
  }, [filters, sort]);

  const more = () => {
    if (!page) return;
    const id = ++req.current;
    setState('more');
    searchFunds(filters, sort, page.rows.length).then(
      (p) => { if (id === req.current) { setPage({ ...p, rows: [...page.rows, ...p.rows] }); setState('ready'); } },
      () => { if (id === req.current) setState('error'); },
    );
  };

  const set = (p: Partial<FundFilters>) => setFilters((f) => ({ ...f, ...p }));
  const live = page?.source === 'live';
  const dirty = !!(filters.q || filters.risk || filters.liquidity || filters.audience || filters.xp);
  const xpTotal = live ? page?.xpTotal ?? 0 : 0;
  const sortId = `${sort.key}:${sort.dir}`;
  const sorts = SORTS.filter(([k]) => (live ? k !== 'risk' && (k !== 'xpRisk' || xpTotal > 0) : k !== 'xpRisk'));
  const counts = page?.counts ?? {};
  const all = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);
  const cats = (Object.keys(FUND_CATEGORY_LABEL) as FundCategory[]).filter((c) => counts[c]);
  const rows = page?.rows ?? [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Fundos de Investimento</h1>
          <div className="sub">{live
            ? <>{num(all, 0)} fundos{filters.xp ? ' disponíveis na XP' : ''} · dados oficiais da CVM{xpTotal && !filters.xp ? ` · ${num(xpTotal, 0)} disponíveis na XP` : ''}{page?.updatedAt ? ` · cotas até ${dateBR(page.updatedAt)}` : ''}</>
            : 'Renda fixa, multimercado, ações e cambial · rentabilidade, taxas e prazo de resgate'}</div>
        </div>
      </div>
      {page && !live && (
        <div className="notice"><b>Fundos de exemplo</b><span>Os fundos, CNPJs e números desta página são fictícios e mostram como a seção funciona, até uma fonte oficial ser conectada.</span></div>
      )}
      <Panel flush foot={<>
        {page ? `${num(rows.length, 0)} de ${num(page.total, 0)} fundos` : 'Carregando…'} · rentabilidade líquida de taxas, antes do imposto · conteúdo informativo, não é recomendação
        {live && <> · Fonte: <a className="link" href="https://dados.cvm.gov.br/group/fundos-de-investimento" target="_blank" rel="noreferrer">dados abertos da CVM</a></>}
        {xpTotal > 0 && <> · Nos fundos com o selo XP, risco, aplicação mínima e prazos de resgate são os da XP</>}
      </>}>
        <div style={{ padding: '0 14px' }}>
          <Tabs<FundCategory | ''> value={filters.category} onChange={(category) => set({ category })}
            options={[['', 'Todos', all], ...cats.map((c) => [c, FUND_CATEGORY_LABEL[c], counts[c]] as [FundCategory, string, number])]} />
          <div className="filters fund-filters">
            <input className="input" placeholder="Nome, gestora ou CNPJ" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar fundo" />
            {xpTotal > 0 && (
              <select className="select" value={filters.xp ? 'xp' : ''} onChange={(e) => set({ xp: e.target.value === 'xp' })} aria-label="Onde investir">
                <option value="">Todos os fundos</option>
                <option value="xp">Disponíveis na XP ({num(xpTotal, 0)})</option>
              </select>
            )}
            {live ? (
              <select className="select" value={filters.audience} onChange={(e) => set({ audience: e.target.value as FundAudience | '' })} aria-label="Público-alvo">
                <option value="">Qualquer público</option>
                {Object.entries(AUDIENCE_LABEL).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
              </select>
            ) : (
              <select className="select" value={filters.risk} onChange={(e) => set({ risk: e.target.value })} aria-label="Nível de risco">
                <option value="">Qualquer risco</option>
                {Object.entries(RISK_LABEL).map(([id, l]) => <option key={id} value={id}>Risco {l.toLowerCase()}</option>)}
              </select>
            )}
            <select className="select" value={filters.liquidity} onChange={(e) => set({ liquidity: e.target.value })} aria-label="Prazo de resgate">
              <option value="">Qualquer resgate</option>
              <option value="0">Resgate em D+0</option>
              <option value="1">Resgate até D+1</option>
              <option value="31">Resgate até D+31</option>
            </select>
            <select className="select" value={sorts.some(([k, d]) => `${k}:${d}` === sortId) ? sortId : ''} aria-label="Ordenar por"
              onChange={(e) => { const s = sorts.find(([k, d]) => `${k}:${d}` === e.target.value); if (s) setSort({ key: s[0], dir: s[1] }); }}>
              <option value="" disabled hidden>Ordem da tabela</option>
              {sorts.map(([k, d, l]) => <option key={k} value={`${k}:${d}`}>{l}</option>)}
            </select>
            {dirty && <button className="btn ghost sm" onClick={() => { setQ(''); setFilters({ ...EMPTY, category: filters.category }); }}>Limpar filtros</button>}
          </div>
        </div>
        {state === 'error' && !rows.length ? (
          <div className="empty" role="alert">Não foi possível carregar os fundos agora. <button className="btn sm" onClick={() => setFilters((f) => ({ ...f }))}>Tentar de novo</button></div>
        ) : !page ? (
          <div className="empty" role="status">Carregando fundos…</div>
        ) : (
          <div aria-busy={state === 'loading'} style={{ opacity: state === 'loading' ? 0.55 : 1, transition: 'opacity .15s' }}>
            <FundTable rows={rows} sort={sort} live={live} selected={selected} full={selected.length >= MAX_ASSETS}
              onSort={(key) => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : ASCENDING.includes(key) ? 1 : -1 }))}
              onToggle={(s) => setSelected((xs) => (xs.includes(s) ? xs.filter((x) => x !== s) : [...xs, s]))} />
            {rows.length < page.total && (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 12 }}>
                <button className="btn" onClick={more} disabled={state === 'more'}>
                  {state === 'more' ? 'Carregando…' : `Mostrar mais ${Math.min(FUND_PAGE, page.total - rows.length)}`}
                </button>
              </div>
            )}
          </div>
        )}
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
