import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { ALL_ASSETS } from '../data/universe';
import { Link, NavLink } from 'react-router-dom';
import type { Asset, DataSource, Quote } from '../types';
import { dirClass, pct, price, signed, timeHM } from '../lib/format';
import { loadHistory, useMarket } from '../services/marketData';
import { lastRateChange, type RateChange } from '../lib/rates';
import { settingsRepo, useRepo, watchlistRepo } from '../services/storage';
import { Icon } from './Icon';
import { reducedMotion } from '../lib/motion';

export const Sparkline = memo(function Sparkline({ data, width = 84, height = 30, up }: { data: number[]; width?: number; height?: number; up?: boolean }) {
  if (!data || data.length < 2) return <svg width={width} height={height} />;
  let min = Infinity, max = -Infinity;
  for (const v of data) { if (v < min) min = v; if (v > max) max = v; }
  const rng = max - min || 1;
  const step = width / (data.length - 1);
  const pts = data.map((v, i) => `${(i * step).toFixed(1)},${(height - 2 - ((v - min) / rng) * (height - 4)).toFixed(1)}`);
  const isUp = up ?? data[data.length - 1] >= data[0];
  const col = isUp ? 'var(--up)' : 'var(--down)';
  const base = height - 2 - ((data[0] - min) / rng) * (height - 4);
  return (
    <svg width={width} height={height} className="spark" aria-hidden="true">
      <line x1="0" x2={width} y1={base} y2={base} stroke="var(--border)" strokeDasharray="2 3" strokeWidth="1" />
      {/* pathLength=1 permite desenhar a linha com stroke-dashoffset (ver .spark-line no CSS) */}
      <polyline className="spark-line" pathLength={1} points={pts.join(' ')} fill="none" stroke={col} strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
});

const FLASH = {
  up: [{ backgroundColor: 'rgba(31, 191, 117, .38)', color: '#eafff4' }, { backgroundColor: 'transparent' }],
  down: [{ backgroundColor: 'rgba(239, 69, 82, .38)', color: '#fff0f1' }, { backgroundColor: 'transparent' }],
};

/**
 * Pisca o valor em verde/vermelho quando a cotação muda (como num terminal de negociação).
 * Usa a Web Animations API: reinicia a cada tick sem remontar o conteúdo (o odômetro dentro
 * dele continua rolando de onde estava) e sem forçar layout.
 */
export function Flash({ value, children, className = '' }: { value?: number; children: ReactNode; className?: string }) {
  const prev = useRef(value);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = value;
    const el = ref.current;
    if (!el || p == null || value == null || value === p || reducedMotion()) return;
    el.animate(FLASH[value > p ? 'up' : 'down'], { duration: 900, easing: 'cubic-bezier(.16, .84, .3, 1)' });
  }, [value]);
  return <span ref={ref} className={'flash ' + className}>{children}</span>;
}

const DIGITS = [...'0123456789'];

function OdometerDigit({ d, delay }: { d: number; delay: number }) {
  // nasce no 0 e rola até o dígito no quadro seguinte; depois rola a cada mudança
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const f = requestAnimationFrame(() => setShown(d));
    return () => cancelAnimationFrame(f);
  }, [d]);
  return (
    <span className="odo-d">
      <span className="odo-strip" style={{ transform: `translateY(${-shown * 10}%)`, transitionDelay: delay + 'ms' }}>
        {DIGITS.map((c) => <span key={c}>{c}</span>)}
      </span>
    </span>
  );
}

/**
 * Odômetro: cada dígito é uma fita de 0 a 9 que rola até o valor. As posições contam da direita,
 * então "9,98" → "10,02" mantém as casas decimais no lugar. Leitores de tela leem o texto inteiro.
 */
export function Odometer({ text }: { text: string }) {
  const chars = [...text];
  const n = chars.length;
  return (
    <span className="odo">
      <span className="sr-only">{text}</span>
      <span className="odo-run" aria-hidden="true">
        {chars.map((c, i) => {
          const pos = n - i;
          return c >= '0' && c <= '9'
            ? <OdometerDigit key={'d' + pos} d={+c} delay={Math.min(i, 8) * 28} />
            : <span key={'s' + pos + c} className="odo-c">{c}</span>;
        })}
      </span>
    </span>
  );
}

export const Change =({ v, box = false, d = 2 }: { v?: number; box?: boolean; d?: number }) => (
  <span className={(box ? 'chg ' : '') + dirClass(v) + ' num'}>{pct(v, d)}</span>
);

export const MarketTag = ({ a }: { a: Asset }) =>
  a.market === 'BR' ? <span className="tag br">BRL</span>
  : a.market === 'US' ? <span className="tag us">USD</span>
  : <span className="tag crypto">◆ USD</span>;

/** Selo da origem da cotação. `dot`: só um ponto colorido (com o texto no title), para cartões estreitos. */
export function SourceTag({ source, delayMin, dot }: { source?: DataSource; delayMin?: number; dot?: boolean }) {
  const [s] = useRepo(settingsRepo);
  if (!source) return null;
  if (source === 'demo') {
    if (!s.showDemoBadges) return null;
    return dot ? <span className="src-dot demo" title="Dados fictícios de demonstração" aria-label="Demonstração" />
      : <span className="tag demo" title="Dados fictícios de demonstração">DEMO</span>;
  }
  if (source === 'delayed') {
    const label = `Cotação com atraso de ${delayMin ?? 15} min`;
    return dot ? <span className="src-dot delayed" title={label} aria-label={label} />
      : <span className="tag delayed" title="Cotação com atraso">ATRASO {delayMin ?? 15}MIN</span>;
  }
  return dot ? <span className="src-dot live" title="Ao vivo" aria-label="Ao vivo" /> : <span className="tag live">AO VIVO</span>;
}

/** Ativos com logo disponível (empresas, fundos e criptos). Índices, futuros e taxas usam o selo de texto. */
const LOGO_CLASSES = new Set(['stock', 'fii', 'etf', 'bdr', 'reit', 'crypto']);
const failedLogos = new Set<string>();

export const Logo = memo(function Logo({ a, size }: { a: Asset; size?: number }) {
  const cls = a.market === 'BR' ? 'br' : a.market === 'US' ? 'us' : 'crypto';
  const [failed, setFailed] = useState(() => failedLogos.has(a.symbol));
  const style = size ? { width: size, height: size } : undefined;
  if (LOGO_CLASSES.has(a.cls) && (!a.realOnly || a.cls === 'stock') && !failed) {
    return (
      <span className={'tk-logo has-img ' + cls} style={style}>
        <img src={`/api/logo?symbol=${a.symbol}`} alt="" loading="lazy" decoding="async" draggable={false}
          onError={() => { failedLogos.add(a.symbol); setFailed(true); }} />
      </span>
    );
  }
  return <span className={'tk-logo ' + cls} style={style}>{a.cls === 'fund' ? 'FI' : a.symbol.replace(/\d+$/, '').slice(0, 3)}</span>;
});

export const TickerCell = ({ a, q }: { a: Asset; q?: Quote }) => (
  <div className="tk">
    <Logo a={a} />
    <div style={{ minWidth: 0 }}>
      <b style={{ display: 'flex', alignItems: 'center', gap: 5 }}>{a.symbol}
        {q && q.source !== 'demo' && <span className={'dot ' + (q.source === 'live' ? 'on' : 'warn')} style={{ width: 5, height: 5, boxShadow: 'none' }}
          title={q.source === 'live' ? `Tempo real · ${q.provider}` : `Atrasado ${q.delayMin ?? 15} min · ${q.provider}`} />}
      </b>
      <span>{a.name}</span>
    </div>
  </div>
);

export function MarketCard({ a, label }: { a: Asset; label?: string }) {
  const q = useMarket((s) => s.quotes[a.symbol]);
  const spark = useMarket((s) => s.sparks[a.symbol]);
  const isRate = a.unit === 'PCT';
  return (
    <Link to={'/ativo/' + a.symbol} className={'mcard' + (isRate ? ' rate' : '')}>
      <div className="t"><span className="lbl" title={label ?? a.name}>{label ?? a.name}</span><SourceTag source={q?.source} delayMin={q?.delayMin} dot /></div>
      <div className="p num"><Flash value={q?.price}>{q ? <Odometer text={price(q.price, a)} /> : '—'}</Flash></div>
      {isRate ? <RateMove symbol={a.symbol} /> : (
        <div className={'c num ' + dirClass(q?.change)}>{signed(q?.change, a.unit === 'PTS' ? 0 : undefined)} ({pct(q?.changePct)})</div>
      )}
      {/* taxa anda em degraus: o minigráfico parecia uma queda forte; no lugar, a última mudança */}
      {!isRate && <Sparkline data={spark ?? []} width={72} up={(q?.change ?? 0) >= 0} />}
    </Link>
  );
}

const rateMoves = new Map<string, Promise<RateChange | null>>();
const monthYear = (t: number) => {
  const d = new Date(t * 1000);
  return d.toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '') + '/' + String(d.getUTCFullYear()).slice(2);
};

/** "−0,25 p.p. em nov./26": a última mudança da taxa no último ano. */
function RateMove({ symbol }: { symbol: string }) {
  const [move, setMove] = useState<RateChange | null | undefined>();
  useEffect(() => {
    let alive = true;
    let p = rateMoves.get(symbol);
    if (!p) {
      p = loadHistory(symbol, '1A').then((h) => (h.source === 'demo' ? null : lastRateChange(h.bars))).catch(() => null);
      rateMoves.set(symbol, p);
    }
    p.then((m) => { if (alive) setMove(m); });
    return () => { alive = false; };
  }, [symbol]);
  if (move === undefined) return <div className="c dim">…</div>;
  if (!move) return <div className="c dim">sem mudança em 12 meses</div>;
  const when = monthYear(move.time);
  return (
    <div className={'c num ' + dirClass(move.delta)} title={`Última mudança: ${signed(move.delta)} ponto percentual em ${when}`}>
      {signed(move.delta)} <span className="dim">em {when}</span>
    </div>
  );
}

export function Panel({ title, right, children, foot, bodyClass, flush }: { title?: ReactNode; right?: ReactNode; children: ReactNode; foot?: ReactNode; bodyClass?: string; flush?: boolean }) {
  return (
    <section className="panel">
      {(title || right) && <div className="panel-head">{typeof title === 'string' ? <h2>{title}</h2> : title}<div className="spacer" />{right}</div>}
      <div className={flush ? bodyClass : 'panel-body ' + (bodyClass ?? '')}>{children}</div>
      {foot && <div className="panel-foot">{foot}</div>}
    </section>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: (T | [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => {
        const [v, l] = Array.isArray(o) ? o : [o, o];
        return <button key={v} className={v === value ? 'active' : ''} onClick={() => onChange(v)} role="tab" aria-selected={v === value}>{l}</button>;
      })}
    </div>
  );
}

/** Último mercado de bolsa aberto (Brasil ou EUA), para o menu lateral voltar a ele. */
const BOLSA_KEY = 'mb:bolsa';
export function lastBolsaPath(): '/brasil' | '/eua' {
  try { return localStorage.getItem(BOLSA_KEY) === '/eua' ? '/eua' : '/brasil'; } catch { return '/brasil'; }
}

/** Seletor dentro da página Bolsa de Valores: troca entre o mercado brasileiro e o americano. */
export function MarketSwitch({ current }: { current: '/brasil' | '/eua' }) {
  useEffect(() => { try { localStorage.setItem(BOLSA_KEY, current); } catch { /* navegação privada */ } }, [current]);
  return (
    <nav className="seg market-switch" aria-label="Escolha o mercado">
      <NavLink to="/brasil" replace>Brasil <span className="dim">B3</span></NavLink>
      <NavLink to="/eua" replace>Estados Unidos <span className="dim">NYSE · Nasdaq</span></NavLink>
    </nav>
  );
}

export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: [T, string, number?][]; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {options.map(([v, l, n]) => (
        <button key={v} className={v === value ? 'active' : ''} onClick={() => onChange(v)} role="tab" aria-selected={v === value}>
          {l}{n != null && <span className="count">{n}</span>}
        </button>
      ))}
    </div>
  );
}

export function UpdatedAt() {
  const t = useMarket((s) => s.lastUpdate);
  const backend = useMarket((s) => s.backend);
  const live = useMarket((s) => s.liveCount);
  return (
    <span className="dim" style={{ fontSize: 11.5 }}>
      Atualizado {t ? timeHM(t) : '—'} · {backend === 'online' && live > 0 ? `${live} ativos via API · demais em demonstração` : 'dados de demonstração'}
    </span>
  );
}

export function StarButton({ symbol }: { symbol: string }) {
  const [lists, setLists] = useRepo(watchlistRepo);
  const on = lists.some((l) => l.symbols.includes(symbol));
  const toggle = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    setLists((ls) => {
      if (on) return ls.map((l) => ({ ...l, symbols: l.symbols.filter((s) => s !== symbol) }));
      if (!ls.length) return [{ id: 'principal', name: 'Principal', symbols: [symbol] }];
      return ls.map((l, i) => (i === 0 ? { ...l, symbols: [...l.symbols, symbol] } : l));
    });
  };
  return (
    <button className={'icon-btn' + (on ? ' on' : '')} onClick={toggle} title={on ? 'Remover da watchlist' : 'Adicionar à watchlist'} aria-label="Watchlist">
      <Icon name="star" size={14} fill={on} />
    </button>
  );
}

export function DemoNotice() {
  const backend = useMarket((s) => s.backend);
  const live = useMarket((s) => s.liveCount);
  const quotes = useMarket((s) => s.quotes);
  // ainda verificando a API ou esperando as primeiras cotações: nada de aviso piscando (e empurrando o layout)
  if (backend === 'checking' || (backend === 'online' && live === 0)) return null;
  if (backend === 'online' && live > 0) {
    // futuros da B3 e fundos não têm fonte conectada: o aviso deles fica nas próprias telas
    const demo = ALL_ASSETS.filter((a) => a.cls !== 'future' && a.cls !== 'fund' && quotes[a.symbol]?.source === 'demo');
    if (!demo.length) return null;
    return (
      <div className="notice">
        <b>Dados mistos</b>
        <span>{demo.length === 1 ? '1 ativo está' : demo.length + ' ativos estão'} sem cotação real no momento e {demo.length === 1 ? 'exibe' : 'exibem'} dados fictícios marcados como DEMO ({demo.slice(0, 6).map((a) => a.symbol).join(', ')}{demo.length > 6 ? '…' : ''}). Os demais são cotações reais.</span>
      </div>
    );
  }
  return (
    <div className="notice">
      <b>Modo demonstração</b>
      {import.meta.env.DEV
        ? <span>Cotações, históricos e indicadores exibidos são fictícios. Inicie o backend (<code>npm run dev:api</code>) e configure as chaves das APIs para dados reais.</span>
        : <span>Não foi possível conectar ao serviço de cotações. Os valores exibidos são fictícios até a conexão voltar.</span>}
    </div>
  );
}

export function Modal({ title, onClose, children, foot }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="panel-head"><h3>{title}</h3><div className="spacer" /><button className="icon-btn" onClick={onClose} aria-label="Fechar"><Icon name="x" /></button></div>
        <div className="panel-body">{children}</div>
        {foot && <div className="panel-foot" style={{ justifyContent: 'flex-end' }}>{foot}</div>}
      </div>
    </div>
  );
}
