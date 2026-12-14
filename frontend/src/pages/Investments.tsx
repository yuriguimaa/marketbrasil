import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { usePageMeta } from '../lib/pageMeta';
import { DemoNotice, Panel, Tabs } from '../components/ui';
import { DayMovers } from '../components/MarketWidgets';
import { BarList, LineChart } from '../components/InvestCharts';
import { useMarket } from '../services/marketData';
import { BR_BDRS, BR_ETFS, BR_FIIS, BR_STOCKS } from '../data/universe';
import { money, num, pct } from '../lib/format';
import {
  compareFixedIncome, projectCompound, repoCrossover, simulateRepo,
  type FixedTitle, type FlowEvent,
} from '../lib/invest';
import {
  CURRENCIES_VS_USD, FGV_EXPOSURE, IPHONE_PRICES, MARKET_CAP_COMPANIES, MARKET_CAP_COUNTRIES, QUARTER,
  REPO_FACTS, REPO_HOW, RESERVES, RETURNS_10Y_BRL, SAME_RATING,
} from '../data/investments';

type TabId = 'calculadora' | 'caixinhas' | 'compromissada' | 'renda-fixa' | 'renda-variavel' | 'internacional' | 'quarter';
const TABS: [TabId, string][] = [
  ['calculadora', 'Calculadora'], ['caixinhas', 'Caixinhas'], ['compromissada', 'Compromissada'], ['renda-fixa', 'Renda Fixa'],
  ['renda-variavel', 'Renda Variável'], ['internacional', 'Internacional'], ['quarter', 'Quarter'],
];

const ACCENT = 'var(--accent)';
const MUTED = 'var(--text-3)';
const SOFT = 'var(--text-2)';

/** Taxas do dia (BCB) para preencher as calculadoras; null enquanto não chegam. */
function useLiveRates() {
  const cdi = useMarket((s) => s.quotes.CDI?.price);
  const selic = useMarket((s) => s.quotes.SELIC?.price);
  return { cdi: cdi && isFinite(cdi) ? cdi : null, selic: selic && isFinite(selic) ? selic : null };
}

/** Preenche um campo com a taxa do dia uma única vez, sem atropelar o que o usuário digitou. */
function usePrefill(live: number | null, set: (v: number) => void) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || live == null) return;
    done.current = true;
    set(+live.toFixed(2));
  }, [live, set]);
}

function NumField({ label, value, onChange, prefix, suffix, step = 1, min = 0, max, hint }: {
  label: string; value: number; onChange: (v: number) => void; prefix?: string; suffix?: string; step?: number; min?: number; max?: number; hint?: ReactNode;
}) {
  return (
    <label className="field inv-field">
      <span>{label}</span>
      <span className="inv-affix">
        {prefix && <i>{prefix}</i>}
        <input className="input num" type="number" inputMode="decimal" value={Number.isFinite(value) ? value : ''} step={step} min={min} max={max}
          onChange={(e) => { const v = parseFloat(e.target.value); onChange(Number.isFinite(v) ? v : 0); }} />
        {suffix && <i>{suffix}</i>}
      </span>
      {hint && <small className="dim">{hint}</small>}
    </label>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'up' | 'down' | 'accent' }) {
  return (
    <div className="inv-stat">
      <span className="k">{label}</span>
      <b className={'v num ' + (tone ?? '')}>{value}</b>
      {sub && <span className="s dim">{sub}</span>}
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="inv-note">{children}</p>;

const yearsLabel = (m: number) => (m === 0 ? 'hoje' : m % 12 === 0 ? `${m / 12}a` : m < 12 ? `${m}m` : `${Math.floor(m / 12)}a${m % 12}m`);
const moneyShort = (v: number) => (Math.abs(v) >= 1e6 ? `R$ ${num(v / 1e6, 1)} mi` : Math.abs(v) >= 1e3 ? `R$ ${num(v / 1e3, 0)} mil` : money(v, 'BRL', 0));

/* ---------------------------------------------------------------- Calculadora */

function Calculator() {
  const [initial, setInitial] = useState(15000);
  const [monthly, setMonthly] = useState(400);
  const [rate, setRate] = useState(0.95);
  const [months, setMonths] = useState(360);
  const [inflation, setInflation] = useState(4.5);
  const [ir, setIr] = useState(15);
  const [events, setEvents] = useState<FlowEvent[]>([]);
  const nextId = useRef(1);

  const p = useMemo(() => projectCompound({ initial, monthly, rateMonthPct: rate, months: Math.min(months, 1200), events }), [initial, monthly, rate, months, events]);
  const grossIncome = p.final * rate / 100;
  const netIncome = grossIncome * (1 - ir / 100);
  const realIncome = netIncome / Math.pow(1 + inflation / 100, months / 12);
  const hasEvents = events.some((e) => e.amount > 0);

  const addEvent = (kind: FlowEvent['kind']) =>
    setEvents((xs) => [...xs, { id: nextId.current++, kind, month: Math.min(months, 60), amount: 0, desc: '' }]);
  const patch = (id: number, d: Partial<FlowEvent>) => setEvents((xs) => xs.map((e) => (e.id === id ? { ...e, ...d } : e)));

  const eventList = (kind: FlowEvent['kind'], title: string, example: string) => (
    <div className="inv-events">
      <div className="inv-events-head">
        <h3>{title}</h3>
        <button className="btn ghost" onClick={() => addEvent(kind)}>+ Adicionar</button>
      </div>
      {events.filter((e) => e.kind === kind).map((e) => (
        <div key={e.id} className="inv-event">
          <input className="input" placeholder={example} value={e.desc} onChange={(x) => patch(e.id, { desc: x.target.value })} aria-label="Descrição" />
          <label className="inv-affix"><i>mês</i><input className="input num" type="number" min={1} max={months} value={e.month} onChange={(x) => patch(e.id, { month: Math.max(1, +x.target.value || 1) })} aria-label="Mês" /></label>
          <label className="inv-affix"><i>R$</i><input className="input num" type="number" min={0} step={1000} value={e.amount || ''} onChange={(x) => patch(e.id, { amount: +x.target.value || 0 })} aria-label="Valor" /></label>
          <button className="icon-btn" onClick={() => setEvents((xs) => xs.filter((y) => y.id !== e.id))} aria-label="Remover">×</button>
        </div>
      ))}
      {!events.some((e) => e.kind === kind) && <div className="dim inv-events-empty">Ex.: {example}</div>}
    </div>
  );

  return (
    <div className="inv-split">
      <Panel title="Variáveis">
        <div className="inv-form">
          <NumField label="Investimento inicial" prefix="R$" value={initial} onChange={setInitial} step={1000} />
          <NumField label="Aplicação mensal" prefix="R$" value={monthly} onChange={setMonthly} step={100} />
          <NumField label="Juros ao mês" suffix="%" value={rate} onChange={setRate} step={0.05} hint={`≈ ${pct((Math.pow(1 + rate / 100, 12) - 1) * 100, 2, false)} ao ano`} />
          <NumField label="Tempo" suffix="meses" value={months} onChange={(v) => setMonths(Math.min(1200, Math.max(1, Math.round(v))))} min={1} max={1200} hint={`${num(months / 12, 1)} anos`} />
          <NumField label="Inflação" suffix="% a.a." value={inflation} onChange={setInflation} step={0.1} />
          <NumField label="Imposto de renda" suffix="%" value={ir} onChange={setIr} step={2.5} max={27.5}
            hint="Renda fixa: 22,5% até 180 dias, 20% até 360, 17,5% até 720 e 15% acima." />
        </div>
      </Panel>
      <div className="stack">
        <Panel>
          <div className="inv-hero">
            <span className="k">Saldo total acumulado</span>
            <b className="num">{money(p.final)}</b>
            <span className="dim">Projeção ao fim de {months} meses ({yearsLabel(months)})</span>
          </div>
          <div className="inv-stats">
            <Stat label="Total investido" value={money(p.invested)} />
            <Stat label="Total em juros" value={money(p.interest)} tone="up" />
            <Stat label="Renda mensal bruta" value={money(grossIncome)} sub={`${num(rate, 2)}% sobre o saldo`} />
            <Stat label="Renda mensal líquida" value={money(netIncome)} sub={`após ${num(ir, 1)}% de IR`} />
            <Stat label="Renda líquida em valores de hoje" value={money(realIncome)} sub={`descontada inflação de ${num(inflation, 2)}% a.a.`} />
            <Stat label="Multiplicador" value={`${num(p.invested > 0 ? p.final / p.invested : 0, 2)}×`} sub="sobre o capital investido" tone="accent" />
          </div>
        </Panel>
        <Panel title={<h3>Evolução do patrimônio</h3>} right={<span className="dim" style={{ fontSize: 11.5 }}>{hasEvents ? 'Com eventos × projeção base' : 'Saldo mês a mês'}</span>}>
          <LineChart
            xLabel={yearsLabel}
            yFmt={moneyShort}
            series={hasEvents
              ? [{ name: 'Saldo com eventos', color: ACCENT, values: p.points.map((x) => x.withEvents) }, { name: 'Projeção base', color: MUTED, dashed: true, values: p.points.map((x) => x.base) }]
              : [{ name: 'Saldo', color: ACCENT, values: p.points.map((x) => x.base) }]}
          />
        </Panel>
        <Panel>
          <div className="inv-events-grid">
            {eventList('aporte', 'Aportes esporádicos', 'venda de um imóvel')}
            {eventList('resgate', 'Resgates esporádicos', 'compra de um imóvel')}
          </div>
        </Panel>
        <Note>Simulação com taxa constante e aportes no fim de cada mês. Não considera custos nem mudanças de alíquota ao longo do tempo. Material informativo, sem garantia de rentabilidade.</Note>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Caixinhas */

function Reserves() {
  return (
    <div className="stack">
      <div className="inv-intro">
        <span className="inv-eyebrow">Reservas de liquidez</span>
        <h2>Caixinhas dos bancos digitais e poupança</h2>
        <p className="muted">Rentabilidade, teto e regras dos principais produtos com liquidez diária.</p>
      </div>
      <div className="inv-reserves">
        {RESERVES.map((r) => (
          <article key={r.bank} className={'inv-reserve' + (r.top ? ' top' : '')}>
            <header>
              <span className="dim">{r.bank}</span>
              {r.top && <span className="tag inv-tag-top">Maior taxa</span>}
            </header>
            <h3>{r.product}</h3>
            <div className="inv-reserve-kv">
              <div><span className="k">Rentabilidade</span><b>{r.yield}</b></div>
              <div><span className="k">Valor máximo</span><b>{r.cap}</b></div>
            </div>
            <p className="muted">{r.rules}</p>
          </article>
        ))}
      </div>
      <Panel flush title={<div><h3>Quadro comparativo</h3><div className="dim" style={{ fontSize: 11 }}>Rentabilidade e elegibilidade lado a lado</div></div>}>
        <div className="tbl-wrap">
          <table className="t">
            <thead><tr><th className="l">Instituição</th><th className="l">Produto</th><th className="l">Rentabilidade</th><th className="l">Teto</th><th className="l">Condições</th></tr></thead>
            <tbody>
              {RESERVES.map((r) => (
                <tr key={r.bank}>
                  <td className="l"><b>{r.bank}</b></td><td className="l">{r.product}</td><td className="l">{r.yield}</td><td className="l">{r.cap}</td>
                  <td className="l inv-wrap muted">{r.rules}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Note>Dados de referência de dezembro de 2026. Taxas e condições mudam a qualquer momento: confirme com a instituição antes de aplicar.</Note>
    </div>
  );
}

/* ---------------------------------------------------------------- Compromissada */

function Repo({ live }: { live: ReturnType<typeof useLiveRates> }) {
  const [amount, setAmount] = useState(1_000_000);
  const [selic, setSelic] = useState(13.65);
  const [days, setDays] = useState(15);
  const [repoPct, setRepoPct] = useState(60);
  const [cdbPct, setCdbPct] = useState(100);
  const [accPct, setAccPct] = useState(10);
  usePrefill(live.selic, setSelic);

  const rows = useMemo(() => simulateRepo({ amount, selicPct: selic, days: Math.min(60, Math.max(1, days)), repoPctCdi: repoPct, cdbPctCdi: cdbPct, accountPctCdi: accPct }), [amount, selic, days, repoPct, cdbPct, accPct]);
  const cross = repoCrossover(rows);
  const last = rows[rows.length - 1];
  const bestName = { repo: 'Compromissada', cdb: 'CDB', account: 'Conta' } as const;

  return (
    <div className="stack">
      <div className="inv-intro">
        <span className="inv-eyebrow">Renda fixa · XP Empresas</span>
        <h2>Compromissada XP</h2>
        <p className="muted">Gestão de caixa com liquidez diária, lastro em crédito privado e letras financeiras, e recompra garantida pela XP. No curtíssimo prazo costuma render mais que CDB ou conta remunerada.</p>
      </div>
      <div className="inv-facts">
        {REPO_FACTS.map(([t, d]) => <div key={t}><b>{t}</b><span className="muted">{d}</span></div>)}
      </div>
      <Panel title={<h3>Como funciona</h3>}>
        <ul className="inv-list">{REPO_HOW.map((x) => <li key={x}>{x}</li>)}</ul>
      </Panel>
      <div className="inv-split">
        <Panel title="Simulador">
          <div className="inv-form">
            <NumField label="Valor aplicado" prefix="R$" value={amount} onChange={setAmount} step={10000} />
            <NumField label="Selic" suffix="% a.a." value={selic} onChange={setSelic} step={0.25} hint={live.selic != null ? `Selic meta hoje: ${num(live.selic, 2)}%` : undefined} />
            <NumField label="Dias úteis simulados" value={days} onChange={(v) => setDays(Math.min(60, Math.max(1, Math.round(v))))} min={1} max={60} />
            <NumField label="Compromissada" suffix="% CDI" value={repoPct} onChange={setRepoPct} />
            <NumField label="CDB" suffix="% CDI" value={cdbPct} onChange={setCdbPct} />
            <NumField label="Conta remunerada" suffix="% CDI" value={accPct} onChange={setAccPct} />
          </div>
        </Panel>
        <div className="stack">
          <Panel>
            <div className="inv-stats">
              <Stat label="Cruzamento com o CDB" value={cross ? `${cross}º d.u.` : `> ${rows.length} d.u.`} sub={cross ? 'a partir daí o CDB rende mais' : 'a compromissada rende mais no período'} tone="accent" />
              <Stat label={`Compromissada em ${rows.length} d.u.`} value={money(last.repo)} sub="líquido de IR" tone="up" />
              <Stat label={`CDB em ${rows.length} d.u.`} value={money(last.cdb)} sub="líquido de IOF e IR" />
            </div>
          </Panel>
          <Panel title={<h3>Rendimento líquido acumulado</h3>}>
            <LineChart
              ticks={Math.min(8, rows.length)}
              xLabel={(i) => `${rows[i]?.day ?? i + 1} d.u.`}
              yFmt={(v) => money(v, 'BRL', 0)}
              height={240}
              series={[
                { name: 'Compromissada', color: ACCENT, values: rows.map((r) => r.repo) },
                { name: 'CDB', color: SOFT, values: rows.map((r) => r.cdb) },
                { name: 'Conta remunerada', color: MUTED, dashed: true, values: rows.map((r) => r.account) },
              ]}
            />
          </Panel>
        </div>
      </div>
      <Panel flush title={<h3>Dia a dia</h3>}>
        <div className="tbl-wrap">
          <table className="t">
            <thead><tr><th>D.U.</th><th>IOF</th><th>Conta remunerada</th><th>CDB</th><th>Compromissada</th><th>Equiv. ao CDB</th><th className="l">Melhor</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.day}>
                  <td>{r.day}</td><td className="dim">{r.iof}%</td><td>{money(r.account)}</td><td>{money(r.cdb)}</td>
                  <td><b>{money(r.repo)}</b></td><td>{isFinite(r.repoVsCdb) ? `${num(r.repoVsCdb, 0)}%` : '—'}</td>
                  <td className="l"><span className={'tag' + (r.best === 'repo' ? ' inv-tag-best' : '')}>{bestName[r.best]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Note>CDI diário ≈ (1 + Selic − 0,10%)^(1/252) − 1. Compromissada isenta de IOF; CDB e conta com IOF regressivo (96% no 1º dia até zero no 30º). IR de 22,5% sobre o rendimento em todos. Material informativo, sem garantia de rentabilidade.</Note>
    </div>
  );
}

/* ---------------------------------------------------------------- Renda fixa */

const FIXED_DEFAULTS: FixedTitle[] = [
  { id: 'pos', name: 'Pós-fixado (CDB/LF)', kind: 'pos', exempt: false, rate: 100 },
  { id: 'pos-ex', name: 'Pós-fixado isento (LCI/LCA)', kind: 'pos', exempt: true, rate: 86 },
  { id: 'pre', name: 'Prefixado (CDB)', kind: 'pre', exempt: false, rate: 15 },
  { id: 'pre-ex', name: 'Prefixado isento (LCI/LCA)', kind: 'pre', exempt: true, rate: 14.5 },
  { id: 'ipca', name: 'IPCA+ (CDB/debênture)', kind: 'ipca', exempt: false, rate: 6.2 },
  { id: 'ipca-ex', name: 'IPCA+ isento (LCI/LCA/deb. incentivada)', kind: 'ipca', exempt: true, rate: 6.3 },
];
const RATE_LABEL = { pos: '% do CDI', pre: '% a.a.', ipca: '% + IPCA' } as const;

function FixedIncome({ live }: { live: ReturnType<typeof useLiveRates> }) {
  const [amount, setAmount] = useState(50000);
  const [cdi, setCdi] = useState(14.9);
  const [ipca, setIpca] = useState(4.5);
  const [months, setMonths] = useState(13);
  const [titles, setTitles] = useState(FIXED_DEFAULTS);
  usePrefill(live.cdi, setCdi);

  const { days, irPct, results } = useMemo(() => compareFixedIncome(amount, cdi, ipca, months, titles), [amount, cdi, ipca, months, titles]);
  const best = results.reduce((a, b) => (b.final > a.final ? b : a), results[0]);

  return (
    <div className="stack">
      <div className="inv-split">
        <Panel title="Dados básicos">
          <div className="inv-form">
            <NumField label="Valor do investimento" prefix="R$" value={amount} onChange={setAmount} step={1000} />
            <NumField label="CDI" suffix="% a.a." value={cdi} onChange={setCdi} step={0.05} hint={live.cdi != null ? `CDI hoje: ${num(live.cdi, 2)}%` : undefined} />
            <NumField label="IPCA" suffix="% a.a." value={ipca} onChange={setIpca} step={0.1} />
            <NumField label="Tempo" suffix="meses" value={months} onChange={(v) => setMonths(Math.min(360, Math.max(1, Math.round(v))))} min={1} max={360}
              hint={`Prazo de ${days} dias · IR de ${num(irPct, 1)}%`} />
          </div>
          <h3 className="inv-sub">Taxas ofertadas</h3>
          <div className="inv-form">
            {titles.map((t) => (
              <NumField key={t.id} label={t.name} suffix={RATE_LABEL[t.kind]} value={t.rate} step={t.kind === 'pos' ? 1 : 0.1}
                onChange={(v) => setTitles((xs) => xs.map((x) => (x.id === t.id ? { ...x, rate: v } : x)))} />
            ))}
          </div>
        </Panel>
        <div className="stack">
          <Panel>
            <div className="inv-stats">
              <Stat label="Melhor resultado" value={best.name} sub={`${money(best.final)} ao fim de ${months} meses`} tone="accent" />
              <Stat label="Rendimento líquido" value={money(best.netGain)} sub={pct(best.netGainPct, 2, false) + ' no período'} tone="up" />
              <Stat label="Contra o CDB 100% do CDI" value={(best.vsReference >= 0 ? '+' : '') + money(best.vsReference)} sub="diferença no valor final" />
            </div>
          </Panel>
          <Panel title={<h3>Valor final líquido</h3>}>
            <BarList label="Valor final líquido por título" fmt={(v) => money(v, 'BRL', 0)}
              data={[...results].sort((a, b) => b.final - a.final).map((r) => [r.name, r.final, r.id === best.id])} />
          </Panel>
          <Note>Compara pós-fixados (CDI), prefixados e IPCA+, incluindo as versões isentas (LCI, LCA e debêntures incentivadas), no mesmo prazo. O IR segue a tabela regressiva e a referência é um CDB de liquidez a 100% do CDI. A inflação do período é tratada como constante.</Note>
        </div>
      </div>
      <Panel flush title={<h3>Comparativo de rendimentos</h3>}>
        <div className="tbl-wrap">
          <table className="t inv-compact">
            <thead><tr><th className="l">Título</th><th>Taxa a.a.</th><th>Taxa a.m.</th><th>Valor bruto</th><th>IR</th><th>IR (R$)</th><th>Rend. líquido</th><th>Rend. líq. %</th><th>Valor final</th><th>Dif. vs CDB liq.</th></tr></thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.id} className={r.id === best.id ? 'inv-row-best' : ''}>
                  <td className="l"><b>{r.name}</b></td>
                  <td>{pct(r.annual, 2, false)}</td><td>{pct(r.monthly, 2, false)}</td><td>{money(r.gross)}</td>
                  <td>{r.exempt ? <span className="tag">Isento</span> : pct(r.irPct, 1, false)}</td><td>{money(r.irValue)}</td>
                  <td>{money(r.netGain)}</td><td>{pct(r.netGainPct, 2, false)}</td><td><b>{money(r.final)}</b></td>
                  <td className={r.vsReference > 0.005 ? 'up' : r.vsReference < -0.005 ? 'down' : 'dim'}>{(r.vsReference > 0.005 ? '+' : '') + money(r.vsReference)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

/* ---------------------------------------------------------------- Renda variável */

function Equities() {
  return (
    <div className="stack">
      <div className="inv-intro">
        <span className="inv-eyebrow">Renda variável · dados de mercado</span>
        <h2>Ações, FIIs, ETFs e BDRs</h2>
        <p className="muted">Maiores altas e baixas do pregão. Clique num ativo para ver gráfico, indicadores e notícias.</p>
      </div>
      <DemoNotice />
      <DayMovers n={8} groups={[['acoes', 'Ações', BR_STOCKS], ['fiis', 'FIIs', BR_FIIS], ['etfs', 'ETFs', BR_ETFS], ['bdrs', 'BDRs', BR_BDRS]]} />
      <div className="inv-links">
        <Link className="btn" to="/brasil">Explorar o mercado brasileiro</Link>
        <Link className="btn" to="/rankings">Ver rankings</Link>
        <Link className="btn" to="/comparador">Comparar ativos</Link>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Internacional */

function International() {
  const tri = (v: number) => (v >= 0.1 ? `US$ ${num(v, 2)} tri` : `US$ ${num(v * 1000, 0)} bi`);
  return (
    <div className="stack">
      <div className="inv-intro">
        <span className="inv-eyebrow">Mercado internacional</span>
        <h2>Por que diversificar fora do Brasil?</h2>
        <p className="muted">O tamanho do Brasil no mundo, o efeito do câmbio no poder de compra e quanto do patrimônio manter em ativos dolarizados.</p>
      </div>
      <div className="grid g-2">
        <Panel title={<div><h3>Valor de mercado: gigantes americanos × Brasil</h3><div className="dim" style={{ fontSize: 11 }}>Só a Apple vale cerca de 49 vezes a Petrobras</div></div>}>
          <BarList label="Valor de mercado em trilhões de dólares" data={MARKET_CAP_COMPANIES} fmt={tri} />
        </Panel>
        <Panel title={<div><h3>Tamanho da bolsa por país</h3><div className="dim" style={{ fontSize: 11 }}>O Brasil é menos de 1% do mercado global</div></div>}>
          <BarList label="Capitalização das bolsas em trilhões de dólares" data={MARKET_CAP_COUNTRIES} fmt={tri} />
        </Panel>
        <Panel title={<div><h3>Moedas contra o dólar em 10 anos</h3><div className="dim" style={{ fontSize: 11 }}>O real perdeu 57%, a maior queda do grupo</div></div>}>
          <BarList label="Variação acumulada contra o dólar" data={CURRENCIES_VS_USD} fmt={(v) => pct(v, 0)} />
        </Panel>
        <Panel title={<div><h3>Retorno acumulado em 10 anos, em reais</h3><div className="dim" style={{ fontSize: 11 }}>O câmbio ampliou o retorno dos ativos americanos</div></div>}>
          <BarList label="Retorno acumulado em reais" data={RETURNS_10Y_BRL} fmt={(v) => pct(v, 0, false)} />
        </Panel>
        <Panel title={<div><h3>O preço do iPhone no Brasil e nos EUA</h3><div className="dim" style={{ fontSize: 11 }}>Não foi o iPhone que ficou caro: foi o real que perdeu valor</div></div>}>
          <LineChart height={230} ticks={IPHONE_PRICES.length} xLabel={(i) => String(IPHONE_PRICES[i].year)} yFmt={(v) => `${num(v, 0)}%`}
            series={[
              { name: 'iPhone no Brasil (R$)', color: ACCENT, values: IPHONE_PRICES.map((x) => (x.brl / IPHONE_PRICES[0].brl) * 100) },
              { name: 'iPhone nos EUA (US$)', color: MUTED, dashed: true, values: IPHONE_PRICES.map((x) => (x.usd / IPHONE_PRICES[0].usd) * 100) },
            ]} />
          <div className="dim" style={{ fontSize: 11 }}>Índice: preço de 2008 = 100. Em 2024: R$ {num(IPHONE_PRICES[IPHONE_PRICES.length - 1].brl, 0)} no Brasil e US$ {IPHONE_PRICES[IPHONE_PRICES.length - 1].usd} nos EUA.</div>
        </Panel>
        <Panel flush title={<div><h3>Risco-país: rating BB (S&P) e Ba1 (Moody's)</h3><div className="dim" style={{ fontSize: 11 }}>Países com a mesma nota de crédito que o Brasil</div></div>}>
          <table className="t">
            <thead><tr><th className="l">País</th><th>S&P</th><th>Moody's</th></tr></thead>
            <tbody>{SAME_RATING.map(([c, s, m]) => <tr key={c} className={c === 'Brasil' ? 'inv-row-best' : ''}><td className="l"><b>{c}</b></td><td>{s}</td><td>{m}</td></tr>)}</tbody>
          </table>
          <p className="muted inv-pad">Investidores estrangeiros tratam a bolsa brasileira como ativo de alto risco e de baixa relevância global.</p>
        </Panel>
      </div>
      <Panel title={<div><h3>Quanto diversificar? Estudo da FGV</h3><div className="dim" style={{ fontSize: 11 }}>Exposição internacional mínima para preservar o poder de compra: entre 15% e 18% do patrimônio</div></div>}>
        <div className="inv-stats six">
          {FGV_EXPOSURE.map(([k, v]) => <Stat key={k} label={k} value={pct(v, 2, false)} />)}
        </div>
      </Panel>
      <Note>Dados do Chartbook XP International (dez/2024), com valores aproximados a partir dos gráficos. Fontes: Bloomberg, S&P Dow Jones Indices, Anbima, FGV ("O impacto cambial no consumo dos brasileiros e a necessidade de diversificação internacional") e XP International. Retorno passado não garante retorno futuro; investir no exterior tem riscos de câmbio, política e regulação.</Note>
    </div>
  );
}

/* ---------------------------------------------------------------- Quarter */

function Quarter() {
  const acc = QUARTER.monthly.reduce<{ fund: number[]; cdi: number[] }>((s, [, f, pc]) => {
    const pf = s.fund[s.fund.length - 1] ?? 0;
    const pcdi = s.cdi[s.cdi.length - 1] ?? 0;
    s.fund.push(((1 + pf / 100) * (1 + f / 100) - 1) * 100);
    s.cdi.push(((1 + pcdi / 100) * (1 + f / pc) - 1) * 100);
    return s;
  }, { fund: [], cdi: [] });
  return (
    <div className="stack">
      <div className="inv-intro">
        <span className="inv-eyebrow">Fundo · renda fixa estruturada</span>
        <h2>{QUARTER.name}</h2>
        <p className="muted">{QUARTER.summary}</p>
      </div>
      <Panel>
        <div className="inv-stats four">
          {QUARTER.stats.map(([k, v, s], i) => <Stat key={k} label={k} value={v} sub={s} tone={i === 1 ? 'up' : undefined} />)}
        </div>
      </Panel>
      <div className="grid g-3">
        {QUARTER.concepts.map(([t, d]) => <Panel key={t} title={<h3>{t}</h3>}><p className="muted inv-p">{d}</p></Panel>)}
      </div>
      <Panel title={<div><h3>Estratégia: vencimentos curtos, caixa todo mês</h3><div className="dim" style={{ fontSize: 11 }}>Precatórios com vencimento de até 2 anos, escalonados para gerar entrada de caixa recorrente</div></div>}>
        <ol className="inv-steps">
          {QUARTER.steps.map(([t, d], i) => <li key={t}><span className="num">{String(i + 1).padStart(2, '0')}</span><div><b>{t}</b><p className="muted">{d}</p></div></li>)}
        </ol>
      </Panel>
      <div className="inv-split wide">
        <Panel flush title={<h3>Rentabilidade mensal em 2025</h3>}>
          <table className="t">
            <thead><tr><th className="l">Mês</th><th>Fundo</th><th>% do CDI</th></tr></thead>
            <tbody>
              {QUARTER.monthly.map(([m, f, c]) => <tr key={m}><td className="l">{m}/25</td><td className="up">{pct(f, 2, false)}</td><td>{pct(c, 2, false)}</td></tr>)}
              <tr className="inv-row-best"><td className="l"><b>Acumulado 2025</b></td><td className="up"><b>19,72%</b></td><td><b>137,80%</b></td></tr>
            </tbody>
          </table>
        </Panel>
        <div className="stack">
          <Panel title={<h3>Acumulado em 2025: fundo × CDI</h3>}>
            <LineChart height={240} ticks={12} xLabel={(i) => QUARTER.monthly[i][0]} yFmt={(v) => `${num(v, 1)}%`}
              series={[{ name: 'Quarter Precatórios', color: ACCENT, values: acc.fund }, { name: 'CDI', color: MUTED, dashed: true, values: acc.cdi }]} />
          </Panel>
          <Panel title={<h3>Ficha técnica</h3>}>
            <div className="kv">{QUARTER.sheet.map(([k, v]) => <div key={k}><div className="k">{k}</div><div className="v">{v}</div></div>)}</div>
          </Panel>
        </div>
      </div>
      <Note>Fonte: {QUARTER.source} Fundo destinado a investidores profissionais. Rentabilidade passada não garante rentabilidade futura. Fundos não têm garantia do administrador, do gestor, de seguro ou do FGC. Leia o regulamento e a lâmina antes de investir.</Note>
    </div>
  );
}

/* ---------------------------------------------------------------- Página */

export default function Investments() {
  usePageMeta('Área de Investimentos', 'Calculadora de juros compostos, caixinhas dos bancos digitais, compromissada, comparador de renda fixa, renda variável, diversificação internacional e o fundo Quarter Precatórios.');
  const [params, setParams] = useSearchParams();
  const raw = params.get('aba');
  const tab: TabId = TABS.some(([id]) => id === raw) ? (raw as TabId) : 'calculadora';
  const live = useLiveRates();

  const body = {
    calculadora: <Calculator />,
    caixinhas: <Reserves />,
    compromissada: <Repo live={live} />,
    'renda-fixa': <FixedIncome live={live} />,
    'renda-variavel': <Equities />,
    internacional: <International />,
    quarter: <Quarter />,
  }[tab];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Área de Investimentos</h1>
          <div className="sub">Calculadoras e referências de renda fixa, liquidez e diversificação · conteúdo informativo, não é recomendação</div>
        </div>
      </div>
      <Tabs value={tab} options={TABS} onChange={(v) => setParams(v === 'calculadora' ? {} : { aba: v }, { replace: true })} />
      <div key={tab} className="inv-pane">{body}</div>
    </>
  );
}

