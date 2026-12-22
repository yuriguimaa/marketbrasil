import type { ReactNode } from 'react';
import type { Fundamentals, Quote } from '../../types';
import { compact, num, pct, price } from '../../lib/format';
import type { Metrics } from '../../lib/compareMetrics';
import { getFund } from '../../data/funds';
import { itemLabel, type ComputedItem } from './model';

type Better = 'max' | 'min';
type Step = 'dia' | 'semana' | 'mês';
const STEP_PLURAL: Record<Step, string> = { dia: 'Dias positivos', semana: 'Semanas positivas', 'mês': 'Meses positivos' };
const STEP_ADJ: Record<Step, string> = { dia: 'diários', semana: 'semanais', 'mês': 'mensais' };

interface MetricRow {
  label: string;
  hint?: string;
  value: (it: ComputedItem, f?: Fundamentals, q?: Quote) => number | undefined;
  format: (v: number, it: ComputedItem) => ReactNode;
  better?: Better;
  colored?: boolean;
  only?: (items: ComputedItem[]) => boolean;
}

const m = (k: keyof Metrics) => (it: ComputedItem) => it.metrics[k];
const pp = (v: number) => pct(v, 2);
const p1 = (v: number) => pct(v, 1, false);

const hasFund = (xs: ComputedItem[]) => xs.some((x) => x.asset.cls === 'fund');

const ROWS = (step: Step): MetricRow[] => [
  { label: 'Rentabilidade no período', value: m('total'), format: pp, better: 'max', colored: true },
  { label: 'Rentabilidade anualizada', value: m('annual'), format: pp, better: 'max', colored: true, hint: 'Taxa equivalente ao ano, pelo período escolhido' },
  { label: '% do CDI', value: m('pctCdi'), format: (v) => num(v, 0) + '%', better: 'max', hint: 'Quanto do CDI do mesmo período o item rendeu' },
  { label: 'Volatilidade anual', value: m('vol'), format: p1, better: 'min', hint: `Desvio-padrão dos retornos ${STEP_ADJ[step]}, anualizado` },
  { label: 'Máximo drawdown', value: m('maxDD'), format: (v) => pct(v, 1), better: 'max', colored: true, hint: 'Maior queda do pico ao vale no período' },
  { label: 'Índice de Sharpe', value: m('sharpe'), format: (v) => num(v, 2), better: 'max', hint: 'Retorno acima do CDI por unidade de volatilidade' },
  { label: STEP_PLURAL[step], value: m('positive'), format: (v) => num(v, 0) + '%', better: 'max' },
  { label: `Melhor ${step}`, value: m('best'), format: pp, colored: true },
  { label: `Pior ${step}`, value: m('worst'), format: pp, colored: true },
  { label: 'Cotação atual', value: (it, _f, q) => (it.asset.cls === 'rate' ? undefined : q?.price), format: (v, it) => price(v, it.asset) },
  { label: 'Volume financeiro (dia)', value: (it, _f, q) => (it.asset.cls === 'rate' || it.asset.cls === 'index' ? undefined : q?.volumeFin || undefined), format: (v, it) => compact(v, it.asset.unit === 'PTS' ? undefined : it.asset.unit) },
  { label: 'Dividend yield (12m)', value: (_it, f) => f?.dy, format: (v) => pct(v, 2, false), better: 'max' },
  { label: 'P/L', value: (_it, f) => (f?.pl != null && f.pl > 0 ? f.pl : undefined), format: (v) => num(v, 1), better: 'min', hint: 'Preço sobre lucro; menor = mais barato (só lucros positivos)' },
  { label: 'P/VP', value: (_it, f) => f?.pvp, format: (v) => num(v, 2), better: 'min' },
  { label: 'Taxa de administração', value: (_it, f) => f?.taxaAdm, format: (v) => pct(v, 2, false), better: 'min', only: hasFund },
  { label: 'Taxa de performance', value: (it) => getFund(it.symbol)?.perfFee, format: (v) => (v ? pct(v, 0, false) : 'não cobra'), better: 'min', only: hasFund, hint: 'Cobrada sobre o que o fundo render acima do benchmark' },
  { label: 'Prazo de resgate', value: (it) => getFund(it.symbol)?.redemptionDays, format: (v) => `D+${v}`, better: 'min', only: hasFund },
  { label: 'Aplicação mínima', value: (it) => getFund(it.symbol)?.minInvestment, format: (v) => 'R$ ' + num(v, 0), better: 'min', only: hasFund },
  { label: 'Patrimônio líquido', value: (it, _f, q) => getFund(it.symbol)?.netWorth ?? (it.asset.cls === 'etf' && it.asset.market === 'BR' ? q?.marketCap : undefined), format: (v) => compact(v, 'BRL'), only: (xs) => hasFund(xs) || xs.some((x) => x.asset.cls === 'etf' && x.asset.market === 'BR') },
];

/**
 * Indicadores (linhas) × itens (colunas). O melhor de cada linha entre os ativos ganha o selo
 * verde; benchmarks aparecem para referência, mas não concorrem.
 */
export function MetricsComparisonTable({ items, fundamentals, quotes, step = 'dia' }: {
  items: ComputedItem[]; fundamentals: Record<string, Fundamentals | undefined>; quotes: Record<string, Quote | undefined>; step?: Step;
}) {
  const rows = ROWS(step).filter((r) => !r.only || r.only(items));
  const demoFund = items.some((it) => !it.benchmark && fundamentals[it.symbol]?.source === 'demo');
  return (
    <>
      <div className="table-wrap cmp-table-wrap">
        <table className="t cmp-table">
          <thead>
            <tr>
              <th scope="col" className="l">Indicador</th>
              {items.map((it) => (
                <th key={it.symbol} scope="col">
                  <span className="cmp-th"><i className={it.benchmark ? 'cmp-dash' : 'cmp-dot'} style={it.benchmark ? { color: it.color } : { background: it.color }} /><span title={it.asset.name}>{itemLabel(it, 24)}</span></span>
                  {it.benchmark && <span className="cmp-th-sub">referência</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const vals = items.map((it) => r.value(it, fundamentals[it.symbol], quotes[it.symbol]));
              const candidates = vals.filter((v, i) => v != null && isFinite(v) && !items[i].benchmark) as number[];
              const best = r.better && candidates.length > 1 ? (r.better === 'max' ? Math.max(...candidates) : Math.min(...candidates)) : undefined;
              // linha sem nenhum valor (ex.: P/L numa comparação só de criptos) não aparece
              if (!vals.some((v) => v != null) && !items.some((it) => it.state === 'loading')) return null;
              return (
                <tr key={r.label}>
                  <th scope="row" className="l" title={r.hint}>{r.label}{r.hint && <span className="cmp-hint" aria-hidden="true">?</span>}</th>
                  {items.map((it, i) => {
                    const v = vals[i];
                    if (it.state === 'loading') return <td key={it.symbol}><span className="skel" style={{ width: 52 }} /></td>;
                    if (v == null || !isFinite(v)) return <td key={it.symbol} className="dim">—</td>;
                    const isBest = best != null && !it.benchmark && v === best;
                    const cls = 'num ' + (r.colored ? (v > 0 ? 'up' : v < 0 ? 'down' : 'flat') : '');
                    return (
                      <td key={it.symbol}>
                        {isBest ? <span className="best-badge num" title="Melhor entre os ativos">{r.format(v, it)}</span> : <span className={cls}>{r.format(v, it)}</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {demoFund && <div className="cmp-foot-note">Alguns indicadores fundamentalistas são de demonstração enquanto a fonte de fundamentos não estiver conectada.</div>}
    </>
  );
}
