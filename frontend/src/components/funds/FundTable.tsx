import { Link } from 'react-router-dom';
import { AUDIENCE_LABEL, FUND_CATEGORY_LABEL, RISK_LABEL } from '../../data/funds';
import { compact, money, num, pct } from '../../lib/format';
import { useTransitionNavigate } from '../../lib/motion';
import type { FundRow, FundSort, FundSortKey } from '../../services/funds';
import type { FundInfo } from '../../types';
import { Change } from '../ui';

export const perfFeeText = (f: FundInfo) => (f.perfFee == null ? '—' : f.perfFee ? `${num(f.perfFee, 0)}%${f.benchmark ? ' sobre ' + f.benchmark : ''}` : 'Não cobra');
export const redemptionText = (f: FundInfo) => (f.redemptionDays == null ? '—' : `D+${f.redemptionDays}`);
/** Nota de risco (fundos de exemplo) ou público-alvo (fundos da CVM, que não têm nota). */
export const RiskOrAudience = ({ f }: { f: FundInfo }) => (f.risk ? <RiskMeter risk={f.risk} /> : <span className="dim">{f.audience ? AUDIENCE_LABEL[f.audience] : '—'}</span>);

export function RiskMeter({ risk }: { risk: NonNullable<FundInfo['risk']> }) {
  return (
    <span className="risk" title={`Risco ${risk} de 5`}>
      <span className="risk-bars" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= risk ? 'on' : ''} />)}</span>
      {RISK_LABEL[risk]}
    </span>
  );
}

interface Props {
  rows: FundRow[];
  sort: FundSort;
  onSort: (key: FundSortKey) => void;
  selected: string[];
  onToggle: (symbol: string) => void;
  /** Fundos da CVM: sem nota de risco (a coluna mostra o público-alvo). */
  live?: boolean;
  /** Seleção cheia: só dá para desmarcar. */
  full: boolean;
}

const HEAD: [FundSortKey, string, boolean?][] = [
  ['name', 'Fundo', true], ['risk', 'Classificação e risco', true], ['month', 'Mês'], ['year', 'Ano'], ['m12', '12M'], ['m24', '24M'],
  ['adminFee', 'Taxas'], ['minInvestment', 'Aplic. mínima'], ['redemptionDays', 'Resgate'], ['netWorth', 'PL e cotistas'],
];

/** Tabela no desktop e cards no celular, com os mesmos dados. */
export function FundTable({ rows, sort, onSort, selected, onToggle, full, live }: Props) {
  const nav = useTransitionNavigate();
  const pick = (f: FundInfo) => {
    const on = selected.includes(f.symbol);
    return <input type="checkbox" className="fund-check" checked={on} disabled={!on && full} onChange={() => onToggle(f.symbol)} aria-label={`Selecionar ${f.name} para comparar`} />;
  };
  if (!rows.length) return <div className="empty">Nenhum fundo encontrado com esses filtros.</div>;
  return (
    <>
      <div className="table-wrap fund-table">
        <table className="t">
          <thead>
            <tr>
              <th scope="col" className="l"><span className="sr-only">Comparar</span></th>
              {HEAD.map(([key, label, left]) => (live && key === 'risk'
                ? <th key={key} scope="col" className="l">Classificação e público</th>
                : <th key={key} scope="col" className={(left ? 'l ' : '') + 'sortable'} aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                  <button type="button" className="th-btn" onClick={() => onSort(key)} aria-label={`Ordenar por ${label}`}>
                    {label}<span className="arr" aria-hidden="true">{sort.key === key ? (sort.dir === 1 ? '↑' : '↓') : ''}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ f, r }) => (
              <tr key={f.symbol} className="click" onClick={() => nav('/ativo/' + f.symbol)}>
                <td className="l" onClick={(e) => e.stopPropagation()}>{pick(f)}</td>
                <td className="l"><Link className="fund-id" to={'/ativo/' + f.symbol} onClick={(e) => e.stopPropagation()}><b>{f.name}</b><span className="dim num">{f.cnpj}</span></Link></td>
                <td className="l"><div className="fund-two"><span className="fund-anbima" title={f.anbima ?? f.cvm}>{f.anbima ?? f.cvm}</span><RiskOrAudience f={f} /></div></td>
                <td><Change v={r.month} /></td><td><Change v={r.year} /></td><td><Change v={r.m12} /></td><td><Change v={r.m24} /></td>
                <td><div className="fund-two num"><span>{f.adminFee == null ? '—' : pct(f.adminFee, 2, false) + ' adm.'}</span><span className="dim">{f.perfFee == null ? '' : f.perfFee ? `${num(f.perfFee, 0)}% perf.` : 'sem perf.'}</span></div></td>
                <td className="num">{money(f.minInvestment, 'BRL', 0)}</td>
                <td className="num">{redemptionText(f)}</td>
                <td><div className="fund-two num"><span>{compact(f.netWorth, 'BRL')}</span><span className="dim">{num(f.holders, 0)} cotistas</span></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="fund-cards">
        {rows.map(({ f, r }) => (
          <article key={f.symbol} className="fund-card">
            <header>
              <Link className="fund-id" to={'/ativo/' + f.symbol}><b>{f.name}</b><span className="dim num">{f.cnpj}</span></Link>
              <label className="fund-pick">{pick(f)}Comparar</label>
            </header>
            <div className="fund-tags"><span className="tag">{FUND_CATEGORY_LABEL[f.category]}</span><RiskOrAudience f={f} /></div>
            <div className="fund-anbima dim">{f.anbima ?? f.cvm}</div>
            <div className="fund-returns">
              {([['Mês', r.month], ['Ano', r.year], ['12M', r.m12], ['24M', r.m24]] as const).map(([k, v]) => <div key={k}><span className="k">{k}</span><Change v={v} /></div>)}
            </div>
            <dl className="fund-facts">
              <div><dt>Taxa de administração</dt><dd className="num">{f.adminFee == null ? '—' : pct(f.adminFee, 2, false) + ' a.a.'}</dd></div>
              <div><dt>Taxa de performance</dt><dd className="num">{perfFeeText(f)}</dd></div>
              <div><dt>Aplicação mínima</dt><dd className="num">{money(f.minInvestment, 'BRL', 0)}</dd></div>
              <div><dt>Resgate</dt><dd className="num">{redemptionText(f)}</dd></div>
              <div><dt>Patrimônio líquido</dt><dd className="num">{compact(f.netWorth, 'BRL')}</dd></div>
              <div><dt>Cotistas</dt><dd className="num">{num(f.holders, 0)}</dd></div>
            </dl>
          </article>
        ))}
      </div>
    </>
  );
}
