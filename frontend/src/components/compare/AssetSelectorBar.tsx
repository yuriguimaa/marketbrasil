import { AssetPicker } from '../AssetPicker';
import { Icon } from '../Icon';
import { Seg } from '../ui';
import { COMPARE_PERIODS, type ComparePeriod } from '../../lib/compareMetrics';
import { BENCHMARKS, itemLabel, MAX_ASSETS, type CompareItem } from './model';

interface Props {
  assets: CompareItem[];
  benchmarks: string[];
  period: ComparePeriod;
  onAdd: (symbol: string) => void;
  onRemove: (symbol: string) => void;
  onToggleBenchmark: (symbol: string) => void;
  onPeriod: (p: ComparePeriod) => void;
}

/** Cabeçalho do comparador: ativos (chips), benchmarks e janela de tempo. */
export function AssetSelectorBar({ assets, benchmarks, period, onAdd, onRemove, onToggleBenchmark, onPeriod }: Props) {
  const left = MAX_ASSETS - assets.length;
  const taken = assets.map((a) => a.symbol);
  return (
    <section className="panel cmp-bar" aria-label="Seleção da comparação">
      <div className="cmp-row">
        <span className="cmp-label">Ativos</span>
        <div className="cmp-chips">
          {assets.map((it) => (
            <span key={it.symbol} className="chip on cmp-chip">
              <i className="cmp-dot" style={{ background: it.color }} /><span title={it.asset.name}>{itemLabel(it)}</span>
              <button type="button" className="icon-btn" onClick={() => onRemove(it.symbol)} aria-label={'Remover ' + it.symbol}><Icon name="x" size={11} /></button>
            </span>
          ))}
          {left > 0
            ? <div className="cmp-picker"><AssetPicker allFunds exclude={taken} placeholder={assets.length ? `Adicionar ativo (${left} ${left === 1 ? 'vaga' : 'vagas'})` : 'Buscar ativo ou fundo: PETR4, Apple, Quarter…'} onPick={(a) => onAdd(a.symbol)} /></div>
            : <span className="dim" style={{ fontSize: 12 }}>Limite de {MAX_ASSETS} ativos. Remova um para trocar.</span>}
        </div>
      </div>
      <div className="cmp-row">
        <span className="cmp-label">Benchmarks</span>
        <div className="cmp-chips">
          {BENCHMARKS.map((b) => {
            const on = benchmarks.includes(b.symbol);
            const asAsset = taken.includes(b.symbol);
            return (
              <button key={b.symbol} type="button" className={'chip cmp-bench' + (on ? ' on' : '')} aria-pressed={on} disabled={asAsset}
                title={asAsset ? b.symbol + ' já está entre os ativos' : b.hint} onClick={() => onToggleBenchmark(b.symbol)}>
                <i className="cmp-dash" style={{ color: b.color }} />{b.label}
              </button>
            );
          })}
        </div>
        <div className="cmp-period"><Seg value={period} options={COMPARE_PERIODS} onChange={onPeriod} /></div>
      </div>
    </section>
  );
}
