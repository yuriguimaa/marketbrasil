import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usePageMeta } from '../lib/pageMeta';
import { Panel, Tabs } from '../components/ui';
import { LineChart } from '../components/InvestCharts';
import { money, num, pct } from '../lib/format';
import { projectCompound, type FlowEvent } from '../lib/invest';
import { QUARTER } from '../data/investments';

type TabId = 'calculadora' | 'quarter';
const TABS: [TabId, string][] = [
  ['calculadora', 'Calculadora'], ['quarter', 'Quarter'],
];

const ACCENT = 'var(--accent)';
const MUTED = 'var(--text-3)';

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
  usePageMeta('Área de Investimentos', 'Calculadora de juros compostos com aportes e resgates, e o fundo Quarter Precatórios.');
  const [params, setParams] = useSearchParams();
  const raw = params.get('aba');
  const tab: TabId = TABS.some(([id]) => id === raw) ? (raw as TabId) : 'calculadora';

  const body = {
    calculadora: <Calculator />,
    quarter: <Quarter />,
  }[tab];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Área de Investimentos</h1>
          <div className="sub">Calculadora de juros compostos e o fundo Quarter Precatórios · conteúdo informativo, não é recomendação</div>
        </div>
      </div>
      <Tabs value={tab} options={TABS} onChange={(v) => setParams(v === 'calculadora' ? {} : { aba: v }, { replace: true })} />
      <div key={tab} className="inv-pane">{body}</div>
    </>
  );
}

