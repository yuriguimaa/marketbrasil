import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { stopSmoothScroll, useTransitionNavigate, useViewTransitionLinks } from '../lib/motion';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ErrorBoundary } from './ErrorBoundary';
import { ALL_ASSETS, CLASS_LABEL, getAsset } from '../data/universe';
import { getFund, isFundId } from '../data/funds';
import { findFunds } from '../services/funds';
import { XpTag } from './funds/FundTable';
import type { Asset } from '../types';
import { clockIn, marketSession } from '../lib/marketHours';
import { useMarket } from '../services/marketData';
import { BullLogo, Icon } from './Icon';
import { Change, lastBolsaPath, MarketTag } from './ui';
import { price } from '../lib/format';
import { authEnabled, signOut, useAuth } from '../services/auth';
import { useWelcome } from '../services/onboarding';
import { WelcomeModal } from './WelcomeModal';

const BOLSA = 'bolsa';

const NAV: { group?: string; items: [string, string, string, string?][] }[] = [
  { items: [['/', 'Notícias', 'news'], ['/visao-geral', 'Visão Geral', 'overview']] },
  { group: 'Mercados', items: [
    // Brasil e EUA são uma página só (Bolsa de Valores), com seletor dentro: veja MarketSwitch.
    [BOLSA, 'Bolsa de Valores', 'br', 'BR · US'],
    ['/cripto', 'Criptomoedas', 'crypto'],
    ['/etfs', 'ETFs', 'etf'],
    ['/fundos', 'Fundos de Investimento', 'fund'],
  ] },
  { group: 'Ferramentas', items: [
    ['/rankings', 'Rankings', 'ranking'],
    ['/comparador', 'Comparador de Ativos', 'compare'],
    ['/investimentos', 'Área de Investimentos', 'invest'],
    ['/cartoes', 'Cartões XP', 'card'],
    ['/calendario', 'Calendário Econômico', 'calendar'],
  ] },
  { group: 'Pessoal', items: [
    ['/watchlist', 'Minha Watchlist', 'star'],
    ['/carteira', 'Minha Carteira', 'wallet'],
    ['/configuracoes', 'Configurações', 'settings'],
    ['/sobre', 'Sobre e termos', 'info'],
  ] },
];

function Sidebar({ onNav }: { onNav: () => void }) {
  const { pathname } = useLocation();
  const inBolsa = pathname === '/brasil' || pathname === '/eua';
  return (
    <aside className="sidebar" aria-label="Navegação principal">
      <Link to="/" className="brand" onClick={onNav} aria-label="MarketBrasil — página inicial">
        <span className="brand-mark"><BullLogo size={20} /></span>
        <span>Market<span style={{ color: 'var(--up)' }}>Brasil</span></span>
      </Link>
      <nav className="nav">
        {NAV.map((g, i) => (
          <div key={i}>
            {g.group && <div className="nav-group">{g.group}</div>}
            {g.items.map(([to, label, icon, flag]) => (
              to === BOLSA ? (
                <NavLink key={to} to={inBolsa ? pathname : lastBolsaPath()} onClick={onNav} title={label} className={inBolsa ? 'active' : ''} aria-current={inBolsa ? 'page' : undefined}>
                  <Icon name={icon} /><span>{label}</span>{flag && <span className="flag">{flag}</span>}
                </NavLink>
              ) :
              <NavLink key={to} to={to} end={to === '/'} onClick={onNav} title={label}>
                <Icon name={icon} /><span>{label}</span>{flag && <span className="flag">{flag}</span>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-foot">
        <span>Dados com fins informativos. Não constitui recomendação de investimento.</span>
        <nav aria-label="Institucional" className="foot-links">
          <Link to="/sobre#termos" onClick={onNav}>Termos</Link>
          <Link to="/sobre#privacidade" onClick={onNav}>Privacidade</Link>
          <Link to="/sobre#faq" onClick={onNav}>FAQ</Link>
        </nav>
        <span>© {new Date().getFullYear()} MarketBrasil</span>
      </div>
    </aside>
  );
}

function Search() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const nav = useTransitionNavigate();
  const quotes = useMarket((s) => s.quotes);

  const local = useMemo(() => {
    const t = q.trim().toUpperCase();
    if (!t) return [];
    const tl = t.toLowerCase();
    return ALL_ASSETS
      .map((a) => ({ a, score: a.symbol === t ? 0 : a.symbol.startsWith(t) ? 1 : a.symbol.includes(t) ? 2 : a.name.toLowerCase().includes(tl) ? 3 : 9 }))
      .filter((x) => x.score < 9).sort((x, y) => x.score - y.score).slice(0, 10).map((x) => x.a);
  }, [q]);
  // fundos da CVM e da XP: milhares, vêm do backend enquanto a pessoa digita
  const [funds, setFunds] = useState<Asset[]>([]);
  useEffect(() => {
    setFunds([]);
    if (q.trim().length < 3) return;
    let alive = true;
    const t = setTimeout(() => {
      findFunds(q, 8, { withoutQuota: true }).then((xs) => { if (alive) setFunds(xs.map((f) => getAsset(f.symbol)).filter((a): a is Asset => !!a)); }, () => {});
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);
  const results = useMemo(() => [...local.slice(0, funds.length ? 6 : 10), ...funds].slice(0, 14), [local, funds]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus(); }
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); ref.current?.focus(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const go = (s: string) => { nav('/ativo/' + s); setQ(''); setOpen(false); ref.current?.blur(); };

  return (
    <div className="search">
      <span className="ico"><Icon name="search" size={15} /></span>
      <input ref={ref} value={q} placeholder="Buscar ticker, nome ou fundo (PETR4, Apple, Bitcoin…)" aria-label="Buscar ativo"
        onChange={(e) => { setQ(e.target.value); setSel(0); setOpen(true); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, results.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
          if (e.key === 'Enter' && results[sel]) go(results[sel].symbol);
          if (e.key === 'Escape') { setOpen(false); ref.current?.blur(); }
        }} />
      <kbd>Ctrl K</kbd>
      {open && results.length > 0 && (
        <div className="search-results" role="listbox">
          {results.map((a, i) => (
            <button key={a.symbol} className={i === sel ? 'sel' : ''} onMouseDown={() => go(a.symbol)} onMouseEnter={() => setSel(i)}>
              <b>{isFundId(a.symbol) ? <>Fundo{getFund(a.symbol)?.xp && <XpTag />}</> : a.symbol}</b>
              <span className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name} <span className="dim">· {isFundId(a.symbol) && getFund(a.symbol)?.live && getFund(a.symbol)?.quota == null ? 'sem cota diária' : CLASS_LABEL[a.cls]}</span></span>
              <span className="num">{isFundId(a.symbol) && getFund(a.symbol)?.quota == null ? '—' : price(quotes[a.symbol]?.price, a)}</span>
              <span style={{ display: 'flex', gap: 6 }}><Change v={quotes[a.symbol]?.changePct} /><MarketTag a={a} /></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Entrar / conta. O site funciona sem login; a conta só guarda a carteira. */
function Account() {
  const { ready, user } = useAuth();
  const navigate = useNavigate();
  if (!authEnabled || !ready) return null;
  if (!user) return <Link to="/entrar" className="btn sm account-btn">Entrar</Link>;
  const name = user.email?.split('@')[0] ?? 'Conta';
  return (
    <span className="account">
      <Link to="/carteira" className="account-chip" title={user.email}><span className="avatar" aria-hidden="true">{name[0]?.toUpperCase()}</span><span className="hide-sm">{name}</span></Link>
      <button className="btn ghost sm" onClick={() => { void signOut().finally(() => navigate('/')); }}>Sair</button>
    </span>
  );
}

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  const br = marketSession('BR', 'stock', now);
  const us = marketSession('US', 'stock', now);
  const backend = useMarket((s) => s.backend);
  const live = useMarket((s) => s.liveCount);
  return (
    <div className="top-right">
      <span className="mkt-status hide-sm" title="Pregão regular B3 (10h–17h)"><span className={'dot ' + (br.isOpen ? 'on' : 'off')} />B3 {br.label.toLowerCase()} · {clockIn('America/Sao_Paulo', now)}</span>
      <span className="mkt-status hide-sm" title="Pregão regular NYSE/Nasdaq (9h30–16h ET)"><span className={'dot ' + (us.isOpen ? 'on' : 'off')} />NYSE {us.label.toLowerCase()} · {clockIn('America/New_York', now)}</span>
      {(() => {
        const ok = backend === 'online' && live > 0;
        const wait = backend === 'checking' || (backend === 'online' && live === 0);
        return (
          <span className="mkt-status" title={ok ? 'Backend conectado' : wait ? 'Conectando ao serviço de cotações' : 'Sem backend: dados de demonstração'}>
            <span className={'dot ' + (ok ? 'on' : wait ? 'off' : 'warn')} />
            {ok ? 'API' : wait ? '…' : 'Demo'}
          </span>
        );
      })()}
      <Account />
    </div>
  );
}

/** Boas-vindas ao entrar na conta, até importar a B3. Fica no layout para valer em qualquer página de chegada. */
function Welcome() {
  const { open, name, close } = useWelcome();
  const navigate = useNavigate();
  if (!open) return null;
  return <WelcomeModal name={name} onClose={close} onConnect={() => { close(); navigate('/carteira?importar=b3'); }} />;
}

export function Layout() {
  const [navOpen, setNavOpen] = useState(false);
  const loc = useLocation();
  // o link de "esqueci a senha" pode voltar para qualquer página (o Supabase manda para o endereço
  // principal quando /entrar não está liberado): onde quer que caia, leva à troca de senha
  const { recovery } = useAuth();
  const navigate = useNavigate();
  useEffect(() => { if (recovery && loc.pathname !== '/entrar') navigate('/entrar', { replace: true }); }, [recovery, loc.pathname, navigate]);
  useViewTransitionLinks();
  // antes da pintura: a nova tela já nasce no topo (e a captura da transição também)
  useLayoutEffect(() => { stopSmoothScroll(); window.scrollTo(0, 0); }, [loc.pathname]);
  return (
    <div className={'app' + (navOpen ? ' nav-open' : '')} onKeyDown={(e) => { if (e.key === 'Escape' && navOpen) setNavOpen(false); }}>
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <Sidebar onNav={() => setNavOpen(false)} />
      <div className="scrim" onClick={() => setNavOpen(false)} />
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setNavOpen((v) => !v)} aria-label={navOpen ? 'Fechar menu' : 'Abrir menu'} aria-expanded={navOpen}><Icon name="menu" /></button>
          <Search />
          <Clock />
          <span className="scroll-progress" aria-hidden="true" />
        </header>
        <main id="conteudo" tabIndex={-1} className="content page-enter" key={loc.pathname}>
          <ErrorBoundary resetKey={loc.pathname}><Outlet /></ErrorBoundary>
        </main>
      </div>
      <Welcome />
    </div>
  );
}
