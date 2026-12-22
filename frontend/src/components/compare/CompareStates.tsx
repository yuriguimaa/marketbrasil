import { Icon } from '../Icon';

/** Esqueleto no formato do gráfico enquanto os históricos chegam. */
export function CompareSkeleton({ height = 380 }: { height?: number }) {
  return (
    <div className="cmp-skel" style={{ height }} role="status" aria-label="Carregando comparação">
      <svg viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 150 C 80 140, 120 110, 180 120 S 300 70, 360 90 S 480 40, 600 50" />
        <path d="M0 150 C 90 155, 150 135, 220 140 S 340 120, 420 125 S 520 105, 600 110" />
      </svg>
    </div>
  );
}

const PRESETS: [string, string[]][] = [
  ['Bancões da B3', ['ITUB4', 'BBDC4', 'BBAS3', 'SANB11']],
  ['Petróleo e mineração', ['PETR4', 'VALE3', 'PRIO3']],
  ['Big techs', ['AAPL', 'MSFT', 'NVDA', 'GOOGL']],
  ['Brasil × EUA × cripto', ['IBOV', 'SPX', 'BTC']],
];

/** Estado vazio: convida a montar a primeira comparação e oferece combinações prontas. */
export function CompareEmpty({ onPreset, available }: { onPreset: (symbols: string[]) => void; available: (s: string) => boolean }) {
  return (
    <div className="cmp-empty">
      <span className="cmp-empty-ico"><Icon name="compare" size={22} /></span>
      <h2>Monte sua primeira comparação</h2>
      <p>Clique no campo Ativos e escolha até 5 fundos, ETFs, ações ou criptos para ver rentabilidade, risco e indicadores lado a lado, contra o CDI, o Ibovespa e a inflação.</p>
      <div className="cmp-presets">
        {PRESETS.map(([label, syms]) => {
          const list = syms.filter(available);
          if (list.length < 2) return null;
          return (
            <button key={label} type="button" className="btn" onClick={() => onPreset(list)}>
              {label}<span className="dim">{list.join(' · ')}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
