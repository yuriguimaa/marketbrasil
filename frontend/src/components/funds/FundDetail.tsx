import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { alignStart, cumulative, curveFrom, periodSource, type Point } from '../../lib/compareMetrics';
import { compact, dirClass, money, num, pct, price } from '../../lib/format';
import { getAsset } from '../../data/universe';
import { fundReturns } from '../../services/funds';
import { AUDIENCE_LABEL } from '../../data/funds';
import { loadHistory, useMarket } from '../../services/marketData';
import { loadPortfolioNews, selectNews } from '../../services/portfolioNews';
import type { Asset, FundInfo, PortfolioNewsItem } from '../../types';
import { Icon } from '../Icon';
import { LineChart } from '../InvestCharts';
import { PortfolioNewsRow } from '../PortfolioNews';
import { Logo, Panel, Seg, StarButton } from '../ui';
import { perfFeeText, redemptionText, RiskMeter, XpRisk, xpRiskBand, XpTag } from './FundTable';

type P = '6M' | '1A' | '2A' | '5A';

/** Valor da curva em cada data pedida (o último conhecido até o dia). */
function valuesAt(c: Point[], times: number[]): number[] {
  let i = 0;
  return times.map((t) => { while (i + 1 < c.length && c[i + 1].t <= t) i++; return c[i]?.v ?? NaN; });
}

/** Página de um fundo: cota, rentabilidade contra o CDI, características e comunicados. */
export function FundDetail({ a, f }: { a: Asset; f: FundInfo }) {
  const q = useMarket((s) => s.quotes[a.symbol]);
  const r = fundReturns(f.symbol);
  const [period, setPeriod] = useState<P>('1A');
  const [curves, setCurves] = useState<{ fund: Point[]; cdi: Point[] } | null>(null);
  const [news, setNews] = useState<PortfolioNewsItem[]>([]);
  /** FII, FIDC, FIP e Fiagro não entram no informe diário da CVM: só cadastro (e dados da XP). */
  const noQuota = !!f.live && f.quota == null;

  useEffect(() => {
    if (noQuota) return;
    let alive = true;
    const src = periodSource(period);
    Promise.all([loadHistory(a.symbol, src.load), loadHistory('CDI', src.load)]).then(([h, c]) => {
      if (!alive) return;
      const [fund, cdi] = alignStart([curveFrom(a, h), curveFrom(getAsset('CDI')!, c)], src.days).map(cumulative);
      setCurves({ fund, cdi });
    }, () => { if (alive) setCurves({ fund: [], cdi: [] }); });
    return () => { alive = false; };
  }, [a, period, noQuota]);

  useEffect(() => {
    let alive = true;
    setNews([]);
    loadPortfolioNews([a]).then((xs) => { if (alive) setNews(selectNews(xs, [a], 'all', 'recent')); });
    return () => { alive = false; };
  }, [a]);

  const times = useMemo(() => curves?.fund.map((p) => p.t) ?? [], [curves]);
  const day = (i: number) => new Date((times[i] ?? 0) * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: '2-digit', timeZone: 'UTC' }).replace(/ de /g, ' ').replace('.', '');

  return (
    <>
      <div style={{ marginBottom: 10 }}>
        <Link to="/fundos" className="link" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="back" size={14} />Fundos de Investimento</Link>
      </div>
      <div className="asset-head">
        <Logo a={a} />
        <div className="fund-head">
          <h1>{f.name}{f.xp && <XpTag />} <span className="tag">{a.sector}</span><StarButton symbol={a.symbol} /></h1>
          <div className="muted" style={{ fontSize: 12.5 }}>{f.legalName} · CNPJ <span className="num">{f.cnpj}</span></div>
        </div>
        <div className="fund-quote">
          <div className="px num">{q ? `R$ ${price(q.price, a)}` : '—'}</div>
          <div className={'chgline num ' + dirClass(q?.change)}>{pct(q?.changePct)} <span className="dim" style={{ fontWeight: 400 }}>{noQuota ? 'sem cota diária na CVM' : f.quotaDate ? 'na cota de ' + f.quotaDate.split('-').reverse().join('/') : 'na última cota'}</span></div>
        </div>
      </div>
      <div className="fund-actions">
        <Link className="btn primary" to={'/carteira?add=' + a.symbol}><Icon name="plus" size={14} />Adicionar à carteira</Link>
        {!noQuota && <Link className="btn" to={'/comparador?ativos=' + a.symbol}><Icon name="compare" size={14} />Comparar</Link>}
      </div>
      {!f.live && <div className="notice"><b>Fundo de exemplo</b><span>Fundo, CNPJ e números fictícios, até uma fonte oficial ser conectada.</span></div>}

      <div className="stat-strip">
        {([['No mês', r.month], ['No ano', r.year], ['12 meses', r.m12], ['24 meses', r.m24]] as const).map(([k, v]) => <div key={k}><div className="k">{k}</div><div className={'v num ' + dirClass(v)}>{pct(v)}</div></div>)}
        <div><div className="k">Patrimônio líquido</div><div className="v num">{compact(f.netWorth, 'BRL')}</div></div>
        <div><div className="k">Cotistas</div><div className="v num">{num(f.holders, 0)}</div></div>
      </div>

      <div className="grid g-main">
        <Panel title="Rentabilidade contra o CDI" right={noQuota ? undefined : <Seg<P> value={period} options={f.live ? ['6M', '1A', '2A', '5A'] : ['6M', '1A', '2A']} onChange={setPeriod} />}>
          {noQuota ? <div className="empty">Este fundo não informa cota diária à CVM: FIIs, FIDCs, FIPs e Fiagros prestam contas por relatórios mensais ou trimestrais. Por isso não há gráfico nem rentabilidade aqui.</div>
            : !curves ? <div className="empty" role="status">Carregando…</div> : curves.fund.length > 1 ? (
            <LineChart height={280} ticks={4} xLabel={day} yFmt={(v) => pct(v, 1, false)}
              series={[
                { name: f.name, color: 'var(--accent)', values: curves.fund.map((p) => p.v) },
                ...(curves.cdi.length > 1 ? [{ name: 'CDI', color: 'var(--text-3)', dashed: true, values: valuesAt(curves.cdi, times) }] : []),
              ]} />
          ) : <div className="empty">Histórico indisponível.</div>}
        </Panel>
        <Panel title="Características" foot={f.live ? `Fonte: dados abertos da CVM (cadastro, extrato e informe diário)${f.xp ? ' e lista de fundos da XP (risco, aplicação mínima e prazos de resgate)' : ''}. Campos com — não foram informados.` : undefined}>
          <dl className="fund-facts one">
            {f.xp && <>
              <div><dt>Disponível na XP</dt><dd>{f.xp.name}</dd></div>
              <div><dt>Risco XP</dt><dd>{f.xp.risk != null ? <><XpRisk risk={f.xp.risk} /> <span className="dim">de 100 · {xpRiskBand(f.xp.risk).toLowerCase()}</span></> : '—'}</dd></div>
              <div><dt>Aplicação mínima na XP</dt><dd className="num">{money(f.xp.minInvestment)}</dd></div>
              <div><dt>Cotização do resgate</dt><dd>{f.xp.quotation ?? '—'}</dd></div>
              <div><dt>Liquidação do resgate</dt><dd>{f.xp.settlement ?? '—'}</dd></div>
            </>}
            <div><dt>Classificação ANBIMA</dt><dd>{f.anbima ?? '—'}</dd></div>
            <div><dt>Classe CVM</dt><dd>{f.cvm}</dd></div>
            {f.risk ? <div><dt>Risco</dt><dd><RiskMeter risk={f.risk} /></dd></div> : <div><dt>Público-alvo</dt><dd>{f.audience ? AUDIENCE_LABEL[f.audience] : '—'}</dd></div>}
            <div><dt>Gestora</dt><dd>{f.manager ?? '—'}</dd></div>
            {f.live && <div><dt>Administrador</dt><dd>{f.administrator ?? '—'}</dd></div>}
            {f.live && <div><dt>Benchmark</dt><dd>{f.benchmark ?? '—'}</dd></div>}
            {f.live && f.open != null && <div><dt>Condomínio</dt><dd>{f.open ? 'Aberto (aplicação e resgate a qualquer tempo)' : 'Fechado'}</dd></div>}
            <div><dt>Taxa de administração</dt><dd className="num">{f.adminFee == null ? '—' : pct(f.adminFee, 2, false) + ' a.a.'}</dd></div>
            <div><dt>Taxa de performance</dt><dd className="num">{perfFeeText(f)}</dd></div>
            {!f.xp && <div><dt>Aplicação mínima</dt><dd className="num">{money(f.minInvestment)}</dd></div>}
            {!f.xp && <div><dt>Prazo de resgate</dt><dd className="num">{redemptionText(f)}</dd></div>}
            {f.live && !noQuota && <div><dt>Volatilidade (12 meses)</dt><dd className="num">{pct(f.vol12m, 2, false)}</dd></div>}
          </dl>
        </Panel>
      </div>
      <div style={{ marginTop: 12 }}>
        <Panel flush title="Comunicados do fundo" foot="Rentabilidade passada não garante rentabilidade futura. Fundos não têm garantia do FGC.">
          {news.length ? news.map((n) => <PortfolioNewsRow key={n.id} n={n} />) : <div className="empty">Nenhum comunicado recente.</div>}
        </Panel>
      </div>
    </>
  );
}
