import { usePageMeta } from '../lib/pageMeta';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BR_STOCKS, CRYPTO, getAsset, US_STOCKS } from '../data/universe';
import { PriceChart } from '../components/PriceChart';
import { NewsRow, useNews } from '../components/NewsList';
import { Change, DemoNotice, Panel, Seg, UpdatedAt } from '../components/ui';
import { CardRow, Heatmap, Movers } from '../components/MarketWidgets';
import { Icon } from '../components/Icon';
import { api, type CalEvent } from '../services/api';
import { useMarket } from '../services/marketData';
import { portfolioRepo } from '../services/portfolio';
import { useRepo, watchlistRepo } from '../services/storage';
import { holdingsOf } from '../lib/holdings';
import { pct, price, signed } from '../lib/format';

const BR_CARDS: [string, string][] = [['IBOV', 'Ibovespa'], ['USDBRL', 'Dólar'], ['IFIX', 'IFIX'], ['CDI', 'CDI'], ['SELIC', 'Selic']];
const US_CARDS: [string, string][] = [['SPX', 'S&P 500'], ['NDX', 'Nasdaq 100'], ['DJI', 'Dow Jones'], ['RUT', 'Russell 2000'], ['VIX', 'VIX']];
const CR_CARDS: [string, string][] = [['BTC', 'Bitcoin'], ['ETH', 'Ethereum'], ['SOL', 'Solana'], ['BNB', 'BNB'], ['XRP', 'XRP']];

const CHART_TABS: [string, string][] = [['IBOV', 'Ibovespa'], ['USDBRL', 'Dólar'], ['SPX', 'S&P 500'], ['NDX', 'Nasdaq'], ['BTC', 'Bitcoin']];

type HeatMkt = 'BR' | 'US' | 'CRYPTO';
const HEAT: Record<HeatMkt, { label: string; assets: typeof BR_STOCKS; to: string }> = {
  BR: { label: 'B3', assets: BR_STOCKS, to: '/brasil' },
  US: { label: 'EUA', assets: US_STOCKS, to: '/eua' },
  CRYPTO: { label: 'Cripto', assets: CRYPTO.slice(0, 20), to: '/cripto' },
};

export default function Dashboard() {
  usePageMeta('Visão Geral', 'Panorama do mercado: Ibovespa, dólar, Selic, CDI, S&P 500, Nasdaq e Bitcoin, com destaques do dia, mapa de calor, agenda econômica e notícias.');
  const [chartSym, setChartSym] = useState('IBOV');
  const [moversMkt, setMoversMkt] = useState<'BR' | 'US'>('BR');
  const [heatMkt, setHeatMkt] = useState<HeatMkt>('BR');
  const news = useNews();
  const heat = HEAT[heatMkt];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Visão Geral</h1>
          <div className="sub"><UpdatedAt /></div>
        </div>
      </div>
      <DemoNotice />

      <YourSummary />

      <h2 className="section-label">Brasil</h2>
      <CardRow items={BR_CARDS} />
      <h2 className="section-label" style={{ marginTop: 14 }}>Estados Unidos</h2>
      <CardRow items={US_CARDS} />
      <h2 className="section-label" style={{ marginTop: 14 }}>◆ Criptomoedas</h2>
      <CardRow items={CR_CARDS} />

      <div className="grid g-main" style={{ marginTop: 16 }}>
        <Panel flush title={<Seg value={chartSym} options={CHART_TABS} onChange={setChartSym} />}
          right={<Link to={'/ativo/' + chartSym} className="link">Abrir análise →</Link>}>
          <PriceChart asset={getAsset(chartSym)!} height={360} defaultPeriod="1D" />
        </Panel>
        <Panel flush title="Destaques do dia" right={<Seg value={moversMkt} options={[['BR', 'B3'], ['US', 'EUA']]} onChange={setMoversMkt} />}>
          <Movers assets={moversMkt === 'BR' ? BR_STOCKS : US_STOCKS} />
        </Panel>
      </div>

      <div className="grid g-main" style={{ marginTop: 12 }}>
        <div className="stack">
          <Panel title={<h2>Mapa de calor <Link to={heat.to} className="link" style={{ marginLeft: 8, fontWeight: 400 }}>Ver todas →</Link></h2>}
            right={<Seg value={heatMkt} options={(Object.keys(HEAT) as HeatMkt[]).map((k) => [k, HEAT[k].label] as [HeatMkt, string])} onChange={setHeatMkt} />}>
            <Heatmap assets={heat.assets} />
          </Panel>
          <UpcomingEvents />
        </div>
        <Panel flush title="Principais notícias do mercado" right={<Link to="/" className="link">Todas →</Link>}
          foot={news ? (news.live ? 'Fontes: portais financeiros brasileiros (RSS)' : 'Manchetes de exemplo — backend de notícias desconectado') : 'Carregando…'}>
          {(news?.items ?? []).slice(0, 9).map((n) => <NewsRow key={n.id} n={n} compact />)}
        </Panel>
      </div>

      <h2 className="section-label" style={{ marginTop: 16 }}>Ferramentas</h2>
      <div className="ov-tools">
        <ToolLink to="/comparador" icon="compare" title="Comparador de Ativos" text="Rentabilidade e risco de até 5 ativos contra CDI, Ibovespa e IPCA." />
        <ToolLink to="/cartoes" icon="card" title="Cartões XP" text="Investback, salas VIP e elegibilidade da linha Visa Infinite." />
        <ToolLink to="/rankings" icon="ranking" title="Rankings" text="Maiores altas, quedas e volumes por período e mercado." />
      </div>
    </>
  );
}

function ToolLink({ to, icon, title, text }: { to: string; icon: string; title: string; text: string }) {
  return (
    <Link to={to} className="ov-tool">
      <span className="ov-tool-icon"><Icon name={icon} size={18} /></span>
      <span><b>{title}</b><span>{text}</span></span>
      <span className="ov-tool-go" aria-hidden="true">→</span>
    </Link>
  );
}

/** Carteira e watchlist de quem já usa o site; some para quem ainda não tem nenhuma das duas. */
function YourSummary() {
  const [txs] = useRepo(portfolioRepo);
  const [lists] = useRepo(watchlistRepo);
  const quotes = useMarket((s) => s.quotes);
  const usd = quotes.USDBRL?.price ?? 5.4;

  const pf = useMemo(() => {
    let value = 0, day = 0, cost = 0, n = 0;
    for (const [sym, h] of holdingsOf(txs)) {
      const a = getAsset(sym);
      if (!a || h.qty <= 1e-12) continue;
      const q = quotes[sym];
      const fx = a.unit === 'USD' ? usd : 1;
      value += (q?.price ?? h.cost / h.qty) * h.qty * fx;
      day += (q?.change ?? 0) * h.qty * fx;
      cost += h.cost * fx;
      n++;
    }
    return n ? { value, day, dayPct: value - day > 0 ? (day / (value - day)) * 100 : 0, pnlPct: cost > 0 ? (value / cost - 1) * 100 : 0, n } : null;
  }, [txs, quotes, usd]);

  const watch = lists[0]?.symbols.slice(0, 6) ?? [];
  if (!pf && !watch.length) return null;

  const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  return (
    <div className={'ov-you' + (pf && watch.length ? '' : ' single')}>
      {pf && (
        <Link to="/carteira" className="ov-card">
          <span className="ov-label">Minha carteira · {pf.n} {pf.n === 1 ? 'ativo' : 'ativos'}</span>
          <span className="ov-big num">{brl(pf.value)}</span>
          <span className="ov-row">
            <span className={'num ' + (pf.day >= 0 ? 'up' : 'down')}>{pf.day >= 0 ? '+' : '−'}{brl(Math.abs(pf.day))} hoje ({pct(pf.dayPct)})</span>
            <span className="dim">· {signed(pf.pnlPct)}% no total</span>
          </span>
        </Link>
      )}
      {watch.length > 0 && (
        <div className="ov-card">
          <span className="ov-label">{lists[0].name} <Link to="/watchlist" className="link" style={{ marginLeft: 6 }}>Abrir →</Link></span>
          <div className="ov-watch">
            {watch.map((sym) => {
              const a = getAsset(sym);
              const q = quotes[sym];
              if (!a) return null;
              return (
                <Link key={sym} to={'/ativo/' + sym} className="ov-chip">
                  <b>{sym}</b><span className="num dim">{q ? price(q.price, a) : '—'}</span><Change v={q?.changePct} />
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

const TZ = 'America/Sao_Paulo';
const dayKey = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: TZ });
const hm = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const shortDay = (t: number) => new Date(t).toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'short', day: '2-digit' });

/** Os próximos eventos de alta importância do calendário econômico, de hoje em diante. */
function UpcomingEvents() {
  const [events, setEvents] = useState<CalEvent[] | null | undefined>();
  useEffect(() => {
    let alive = true;
    api.calendar().then((d) => { if (alive) setEvents(d ? d.events : null); });
    return () => { alive = false; };
  }, []);

  const today = dayKey(Date.now());
  // primeiro o que vem pela frente (alta e média importância); se for pouco, o que já saiu de mais
  // importante na semana, com o resultado — o calendário cobre só a semana corrente
  const { next, past } = useMemo(() => {
    if (!events) return { next: [], past: [] };
    const since = Date.now() - 2 * 3600_000;
    const real = events.filter((e) => e.category !== 'holiday');
    const next = real.filter((e) => e.importance >= 2 && e.time >= since).sort((a, b) => a.time - b.time).slice(0, 5);
    const past = next.length >= 4 ? [] : real.filter((e) => e.importance === 3 && e.time < since)
      // Brasil primeiro (Copom, IPCA), depois os de fora; dentro de cada um, o mais recente antes
      .sort((a, b) => Number(a.country !== 'BR') - Number(b.country !== 'BR') || b.time - a.time).slice(0, 5 - next.length);
    return { next, past };
  }, [events]);

  const row = (e: CalEvent) => (
    <Link key={e.id} to="/calendario" className="ov-event">
      <span className="ov-when">{dayKey(e.time) === today ? (e.allDay ? 'Hoje' : hm(e.time)) : shortDay(e.time)}</span>
      <span className={'cal-cc ' + e.country}>{e.country}</span>
      <span className="ov-ev-title">{e.title}</span>
      <span className="num dim ov-ev-val">{e.actual ? <b>{e.actual}</b> : e.forecast ? `proj. ${e.forecast}` : e.previous ? `ant. ${e.previous}` : ''}</span>
    </Link>
  );

  return (
    <Panel flush title="Agenda econômica" right={<Link to="/calendario" className="link">Calendário →</Link>}>
      {events === undefined ? <div className="empty">Carregando…</div>
        : events === null ? <div className="empty">Calendário indisponível no momento.</div>
        : !next.length && !past.length ? <div className="empty">Nenhum evento importante nesta semana.</div>
        : <>
          {next.length > 0 && <div className="section-label ov-ev-head">A seguir</div>}
          {next.map(row)}
          {past.length > 0 && <div className="section-label ov-ev-head">Já saiu nesta semana</div>}
          {past.map(row)}
        </>}
    </Panel>
  );
}
