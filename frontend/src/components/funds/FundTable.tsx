import { Link } from 'react-router-dom';
import { AUDIENCE_LABEL, FUND_CATEGORY_LABEL, RISK_LABEL } from '../../data/funds';
import { compact, money, num, pct } from '../../lib/format';
import { useTransitionNavigate } from '../../lib/motion';
import type { FundRow, FundSort, FundSortKey } from '../../services/funds';
import type { FundInfo } from '../../types';
import { Change } from '../ui';

export const perfFeeText = (f: FundInfo) => (f.perfFee == null ? '—' : f.perfFee ? `${num(f.perfFee, 0)}%${f.benchmark ? ' sobre ' + f.benchmark : ''}` : 'Não cobra');
/** "D+30 (Dias Corridos)" vira "D+30 corridos"; regra de fundo fechado vira null (o texto inteiro fica no detalhe). */
export const xpTerm = (s?: string) => {
  const m = s?.match(/^D\+(\d+)\s*\(dias (úteis|uteis|corridos)\)/i);
  return m ? `D+${m[1]} ${/corridos/i.test(m[2]) ? 'corridos' : 'úteis'}` : null;
};
/** Resgate: prazos da XP quando houver; senão, o prazo de pagamento informado à CVM. */
export const redemptionText = (f: FundInfo) => {
  if (f.xp?.quotation) return xpTerm(f.xp.quotation) ?? 'Fundo fechado';
  return f.redemptionDays == null ? '—' : `D+${f.redemptionDays}`;
};
/** Aplicação mínima na XP, quando o fundo está lá; senão, a do regulamento (CVM). */
export const minInvestmentOf = (f: FundInfo) => f.xp?.minInvestment ?? f.minInvestment;

/** Faixas que a própria XP usa no filtro de risco. */
export const xpRiskBand = (r: number) => (r <= 5 ? 'Baixo' : r <= 25 ? 'Médio' : 'Alto');
export const XpRisk = ({ risk }: { risk: number }) => (
  <span className={'xp-risk ' + xpRiskBand(risk).toLowerCase().replace('é', 'e')} title={`Risco XP ${risk} de 100 (${xpRiskBand(risk).toLowerCase()})`}>Risco XP <b className="num">{risk}</b></span>
);
export const XpTag = () => <span className="xp-tag" title="Disponível na XP">XP</span>;
/** Nota de risco: da XP (0 a 100), dos fundos de exemplo (1 a 5) ou, sem nota, o público-alvo. */
export const RiskOrAudience = ({ f }: { f: FundInfo }) => (f.xp?.risk != null ? <XpRisk risk={f.xp.risk} /> : f.risk ? <RiskMeter risk={f.risk} /> : <span className="dim">{f.audience ? AUDIENCE_LABEL[f.audience] : '—'}</span>);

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
    // FII, FIDC, FIP e Fiagro sem informe diário: sem histórico, não entram no comparador
    const noHistory = !!f.live && f.quota == null;
    return <input type="checkbox" className="fund-check" checked={on} disabled={!on && (full || noHistory)} onChange={() => onToggle(f.symbol)}
      title={noHistory ? 'Sem cota diária na CVM: não dá para comparar a rentabilidade' : undefined}
      aria-label={noHistory ? `${f.name}: sem cota diária, fora do comparador` : `Selecionar ${f.name} para comparar`} />;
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
                ? <th key={key} scope="col" className="l sortable" aria-sort={sort.key === 'xpRisk' ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                  <button type="button" className="th-btn" onClick={() => onSort('xpRisk')} aria-label="Ordenar por risco XP">
                    Classificação e risco XP<span className="arr" aria-hidden="true">{sort.key === 'xpRisk' ? (sort.dir === 1 ? '↑' : '↓') : ''}</span>
                  </button>
                </th>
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
                <td className="l"><Link className="fund-id" to={'/ativo/' + f.symbol} onClick={(e) => e.stopPropagation()}><b>{f.name}{f.xp && <XpTag />}</b><span className="dim num">{f.cnpj}</span></Link></td>
                <td className="l"><div className="fund-two"><span className="fund-anbima" title={f.anbima ?? f.cvm}>{f.anbima ?? f.cvm}</span><RiskOrAudience f={f} /></div></td>
                <td><Change v={r.month} /></td><td><Change v={r.year} /></td><td><Change v={r.m12} /></td><td><Change v={r.m24} /></td>
                <td><div className="fund-two num"><span>{f.adminFee == null ? '—' : pct(f.adminFee, 2, false) + ' adm.'}</span><span className="dim">{f.perfFee == null ? '' : f.perfFee ? `${num(f.perfFee, 0)}% perf.` : 'sem perf.'}</span></div></td>
                <td className="num">{money(minInvestmentOf(f), 'BRL', 0)}</td>
                <td className="num" title={f.xp?.quotation ? `Cotização: ${f.xp.quotation}${f.xp.settlement ? ' · Liquidação: ' + f.xp.settlement : ''}` : undefined}>{redemptionText(f)}</td>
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
              <Link className="fund-id" to={'/ativo/' + f.symbol}><b>{f.name}{f.xp && <XpTag />}</b><span className="dim num">{f.cnpj}</span></Link>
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
              <div><dt>Aplicação mínima</dt><dd className="num">{money(minInvestmentOf(f), 'BRL', 0)}</dd></div>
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
