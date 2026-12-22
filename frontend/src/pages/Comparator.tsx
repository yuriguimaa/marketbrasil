import { currentSymbol } from '../data/renamed';
/**
 * Comparador de Ativos (ComparisonContainer): o estado vive na URL
 * (?ativos=PETR4,VALE3&bench=CDI,IBOV&periodo=1A), então recarregar ou compartilhar o link
 * abre exatamente a mesma comparação.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { usePageMeta } from '../lib/pageMeta';
import { getAsset } from '../data/universe';
import { useEnsureFunds } from '../services/funds';
import { getFund, isFundId } from '../data/funds';
import { loadFundamentals, loadHistory, perf, useMarket } from '../services/marketData';
import { alignStart, commonStep, COMPARE_PERIODS, cumulative, curveFrom, metrics, periodSource, resample, type ComparePeriod } from '../lib/compareMetrics';
import { deleteComparison, saveComparison, sameComparison, useSavedComparisons } from '../services/comparisons';
import type { Fundamentals, History } from '../types';
import { Panel, UpdatedAt } from '../components/ui';
import { Icon } from '../components/Icon';
import { AssetSelectorBar } from '../components/compare/AssetSelectorBar';
import { ChartLegend, PerformanceChart } from '../components/compare/PerformanceChart';
import { AssetNews } from '../components/AssetNews';
import { MetricsComparisonTable } from '../components/compare/MetricsComparisonTable';
import { CompareEmpty, CompareSkeleton } from '../components/compare/CompareStates';
import { ASSET_COLORS, BENCHMARKS, BENCHMARK_SYMBOLS, DEFAULT_BENCHMARKS, MAX_ASSETS, type CompareItem, type ComputedItem, itemLabel } from '../components/compare/model';

const PERIOD_IDS = COMPARE_PERIODS.map(([p]) => p);
/** Duração esperada de cada período, em dias corridos (Máx não tem). */
const WANTED_DAYS: Record<ComparePeriod, number> = { '1M': 30, '3M': 91, '6M': 182, '1A': 365, '2A': 730, '5A': 1826, MAX: 0 };
const STEP_ADJ = { dia: 'diários', semana: 'semanais', 'mês': 'mensais' } as const;
const periodLabel = (p: ComparePeriod) => COMPARE_PERIODS.find(([id]) => id === p)?.[1] ?? p;

/** Lê e valida a seleção da URL (ignora símbolos desconhecidos e repetidos). */
function parseParams(sp: URLSearchParams) {
  const symbols = [...new Set((sp.get('ativos') ?? '').toUpperCase().split(',').map((s) => s.trim()).map(currentSymbol).filter((s) => s && getAsset(s)))].slice(0, MAX_ASSETS);
  const rawBench = sp.get('bench');
  const benchmarks = (rawBench == null ? DEFAULT_BENCHMARKS : rawBench.toUpperCase().split(','))
    .filter((s) => BENCHMARK_SYMBOLS.includes(s) && !symbols.includes(s));
  const p = (sp.get('periodo') ?? '1A').toUpperCase().replace('MÁX', 'MAX') as ComparePeriod;
  return { symbols, benchmarks: [...new Set(benchmarks)], period: PERIOD_IDS.includes(p) ? p : '1A' as ComparePeriod };
}

type Loaded = Record<string, { state: 'loading' | 'ready' | 'error'; h?: History }>;

export default function Comparator() {
  usePageMeta('Comparador de Ativos', 'Compare rentabilidade, volatilidade, drawdown e indicadores de até cinco ativos do Brasil, dos EUA e de criptomoedas, contra CDI, Ibovespa e IPCA.');
  const [sp, setSp] = useSearchParams();
  const { symbols, benchmarks, period } = useMemo(() => parseParams(sp), [sp]);
  // fundos da CVM no link (pelo CNPJ): nome, taxas e cota chegam do backend
  const fundsVersion = useEnsureFunds(symbols);
  const quotes = useMarket((s) => s.quotes);

  const update = useCallback((next: Partial<{ symbols: string[]; benchmarks: string[]; period: ComparePeriod }>) => {
    const s = next.symbols ?? symbols;
    const p = new URLSearchParams();
    if (s.length) p.set('ativos', s.join(','));
    p.set('bench', (next.benchmarks ?? benchmarks).filter((b) => !s.includes(b)).join(','));
    p.set('periodo', next.period ?? period);
    setSp(p, { replace: true });
  }, [symbols, benchmarks, period, setSp]);

  const items: CompareItem[] = useMemo(() => [
    ...symbols.map((s, i) => ({ symbol: s, asset: getAsset(s)!, color: ASSET_COLORS[i % ASSET_COLORS.length], benchmark: false })),
    ...BENCHMARKS.filter((b) => benchmarks.includes(b.symbol)).map((b) => ({ symbol: b.symbol, asset: getAsset(b.symbol)!, color: b.color, benchmark: true })),
  ].filter((it) => it.asset), [symbols, benchmarks, fundsVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- históricos (o CDI é sempre carregado: é a base do Sharpe e do "% do CDI") ----------
  const src = periodSource(period);
  const needed = useMemo(() => [...new Set([...items.map((it) => it.symbol), 'CDI'])], [items]);
  const [loaded, setLoaded] = useState<Loaded>({});
  const [retry, setRetry] = useState(0);
  const loadKey = needed.join(',') + '|' + src.load;
  useEffect(() => {
    if (!symbols.length) return;
    let alive = true;
    // o que já está carregado para este período continua na tela; só o que falta mostra esqueleto
    setLoaded((prev) => Object.fromEntries(needed.map((s) => [s, prev[s]?.state === 'ready' && prev[s].h?.period === src.load ? prev[s] : { state: 'loading' as const }])));
    needed.forEach((s) => {
      loadHistory(s, src.load).then(
        (h) => {
          // inflação fictícia induz a erro: sem a série real do IPCA, ele fica indisponível
          const ok = h.bars.length > 1 && !(s === 'IPCA' && h.source === 'demo');
          if (alive) setLoaded((p) => ({ ...p, [s]: ok ? { state: 'ready', h } : { state: 'error' } }));
        },
        () => { if (alive) setLoaded((p) => ({ ...p, [s]: { state: 'error' } })); },
      );
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey, retry]);

  // ---------- fundamentos dos ativos ----------
  const [funds, setFunds] = useState<Record<string, Fundamentals | undefined>>({});
  useEffect(() => {
    let alive = true;
    for (const s of symbols) {
      const a = getAsset(s);
      if (!a || ['index', 'rate', 'fx', 'future', 'crypto'].includes(a.cls)) continue;
      loadFundamentals(a).then((f) => { if (alive) setFunds((p) => ({ ...p, [s]: f })); }, () => {});
    }
    return () => { alive = false; };
  }, [symbols, fundsVersion]);

  // ---------- curvas alinhadas + indicadores ----------
  const { computed, step, startedLate } = useMemo(() => {
    const ready = (s: string) => loaded[s]?.state === 'ready' && loaded[s].h;
    const keys = needed.filter((s) => ready(s));
    const raw = keys.map((s) => curveFrom(getAsset(s)!, loaded[s].h!));
    const aligned = alignStart(raw, src.days);
    // todas na mesma frequência (históricos longos chegam semanais): senão a volatilidade não é comparável
    const step = commonStep(aligned.filter((_, i) => getAsset(keys[i])!.cls !== 'rate'));
    const bySym = Object.fromEntries(keys.map((s, i) => [s, resample(aligned[i], step)]));
    const cdi = bySym.CDI;
    // um ativo com histórico mais curto que o período pedido encurta a janela de todos: avisa quem foi
    const wanted = src.days ?? WANTED_DAYS[period];
    const end = Math.max(0, ...aligned.map((c) => c[c.length - 1]?.t ?? 0));
    const cut = end - (wanted - 20) * 86400;
    const startedLate = wanted ? keys.filter((s, i) => s !== 'CDI' && raw[i].length > 1 && raw[i][0].t > cut) : [];
    const computed: ComputedItem[] = items.map((it) => {
      const st = loaded[it.symbol]?.state ?? 'loading';
      const c = bySym[it.symbol];
      if (st !== 'ready' || !c) return { ...it, state: st, cumulative: [], metrics: {} };
      return { ...it, state: st, source: loaded[it.symbol].h!.source, cumulative: cumulative(c), metrics: metrics(c, it.asset.cls === 'rate', cdi, step.perYear) };
    });
    return { computed, step, startedLate };
  }, [items, loaded, needed, src.days, period]);

  const anyLoading = computed.some((c) => c.state === 'loading');
  // FII, FIDC, FIP e Fiagro não informam cota diária: entram na comparação só com as características
  const noQuota = (s: string) => isFundId(s) && !!getFund(s)?.live && getFund(s)?.quota == null;
  // fundo que parou de informar cota: não é falha de carregamento, então tentar de novo não adianta
  const stoppedAt = (s: string) => {
    const d = isFundId(s) ? getFund(s)?.quotaDate : undefined;
    return d && Date.now() - Date.parse(d) > 45 * 86_400_000 ? d.split('-').reverse().join('/') : undefined;
  };
  // ETF ou ação da B3 que ainda não negociou (ou só tem um pregão): também não adianta tentar de novo
  const noTrades = (s: string) => { const a = getAsset(s); return !!a?.realOnly && perf(a, 5) == null; };
  const untraded = computed.filter((c) => c.state === 'error' && noTrades(c.symbol));
  const stopped = computed.filter((c) => stoppedAt(c.symbol));
  const failed = computed.filter((c) => c.state === 'error' && !noQuota(c.symbol) && !stoppedAt(c.symbol) && !noTrades(c.symbol));
  const withoutQuota = computed.filter((c) => noQuota(c.symbol));
  // memorizado: o gráfico só é recriado quando as curvas mudam, não a cada cotação nova
  const chartItems = useMemo(() => computed.filter((c) => c.state === 'ready' && c.cumulative.length > 1), [computed]);
  const demo = chartItems.filter((c) => c.source === 'demo').map((c) => c.symbol);
  const range = chartItems[0]?.cumulative;

  // fundos têm os próprios comunicados; aqui entram os ativos de bolsa e cripto
  const newsSymbols = symbols.filter((s) => !isFundId(s) && getAsset(s)?.cls !== 'future');

  // ---------- legenda ----------
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [zoomValues, setZoomValues] = useState<Record<string, number | undefined> | null>(null);
  const toggle = (s: string) => setHidden((h) => { const n = new Set(h); if (n.has(s)) n.delete(s); else n.add(s); return n; });

  // ---------- salvar e compartilhar ----------
  const saved = useSavedComparisons();
  const current = { symbols, benchmarks, period };
  const match = saved.list.find((c) => sameComparison(c, current));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string>();
  const flash = (m: string) => { setMsg(m); window.setTimeout(() => setMsg(undefined), 2400); };
  const onSave = async () => {
    setBusy(true);
    try {
      if (match) { await deleteComparison(match.id); flash('Comparação removida dos salvos'); }
      else { await saveComparison({ ...current, name: `${symbols.join(' × ')} · ${periodLabel(period)}` }); flash(saved.mode === 'cloud' ? 'Salva na sua conta' : 'Salva neste navegador'); }
    } catch (e) { flash(e instanceof Error ? e.message : 'Não foi possível salvar. Tente de novo.'); }
    finally { setBusy(false); }
  };
  const onCopy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); flash('Link copiado'); }
    catch { flash('Copie o endereço da barra do navegador'); }
  };
  const linkFor = (c: { symbols: string[]; benchmarks: string[]; period: string }) => `/comparador?ativos=${c.symbols.join(',')}&bench=${c.benchmarks.join(',')}&periodo=${c.period}`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Comparador de Ativos</h1>
          <div className="sub">Rentabilidade, risco e indicadores lado a lado · até {MAX_ASSETS} ativos · <UpdatedAt /></div>
        </div>
        {symbols.length > 0 && (
          <div className="actions">
            <span className="cmp-msg" role="status">{msg}</span>
            <button type="button" className="btn" onClick={onCopy}><Icon name="link" size={14} />Copiar link</button>
            <button type="button" className={'btn' + (match ? ' primary' : '')} onClick={onSave} disabled={busy} aria-pressed={!!match}>
              <Icon name="star" size={14} fill={!!match} />{match ? 'Comparação salva' : 'Salvar comparação'}
            </button>
          </div>
        )}
      </div>

      <AssetSelectorBar
        assets={items.filter((it) => !it.benchmark)} benchmarks={benchmarks} period={period}
        onAdd={(s) => update({ symbols: [...symbols, s], benchmarks: benchmarks.filter((b) => b !== s) })}
        onRemove={(s) => update({ symbols: symbols.filter((x) => x !== s) })}
        onToggleBenchmark={(b) => update({ benchmarks: benchmarks.includes(b) ? benchmarks.filter((x) => x !== b) : [...benchmarks, b] })}
        onPeriod={(p) => update({ period: p })}
      />

      {!symbols.length ? (
        <Panel><CompareEmpty available={(s) => !!getAsset(s)} onPreset={(syms) => update({ symbols: syms })} /></Panel>
      ) : (
        <>
          {failed.length > 0 && (
            <div className="notice cmp-error" role="alert">
              <b>Histórico indisponível</b>
              <span>Não foi possível carregar {failed.map((f) => itemLabel(f)).join(', ')}. Os demais continuam na comparação.</span>
              <button type="button" className="btn sm" onClick={() => setRetry((n) => n + 1)}><Icon name="refresh" size={13} />Tentar de novo</button>
            </div>
          )}
          {untraded.length > 0 && (
            <div className="notice" role="status">
              <b style={{ whiteSpace: 'nowrap' }}>Sem histórico</b>
              <span>Ainda não há negociações suficientes de {untraded.map((f) => itemLabel(f)).join(', ')} para montar o gráfico. Os demais continuam na comparação.</span>
            </div>
          )}
          {stopped.length > 0 && (
            <div className="notice" role="status">
              <b style={{ whiteSpace: 'nowrap' }}>Cota parada</b>
              <span>A CVM não tem cotas recentes de {stopped.map((f) => `${itemLabel(f)} (última em ${stoppedAt(f.symbol)})`).join(', ')}. A comparação só vale até essa data; em períodos mais curtos, o fundo fica fora do gráfico.</span>
            </div>
          )}
          {withoutQuota.length > 0 && (
            <div className="notice" role="status">
              <b style={{ whiteSpace: 'nowrap' }}>Sem cota diária</b>
              <span>{withoutQuota.map((f) => itemLabel(f)).join(', ')} {withoutQuota.length > 1 ? 'não informam' : 'não informa'} cota diária à CVM (FIIs, FIDCs, FIPs e Fiagros prestam contas por relatórios mensais ou trimestrais). Por isso {withoutQuota.length > 1 ? 'ficam' : 'fica'} fora do gráfico de rentabilidade, mas as características aparecem na tabela.</span>
            </div>
          )}

          <Panel flush
            title={<h2>Rentabilidade acumulada</h2>}
            right={range && range.length > 1 ? <span className="dim" style={{ fontSize: 12 }}>{fmtDay(range[0].t)} a {fmtDay(range[range.length - 1].t)}</span> : undefined}
            foot={<>
              Variação % desde o início do período, na moeda de cada ativo. CDI e IPCA acumulados pelas taxas do Banco Central.
              {startedLate.length > 0 && <> Período encurtado: o histórico de {startedLate.join(', ')} é mais curto, e a comparação começa no mesmo dia para todos.</>}
              {demo.length > 0 && <> <span className="tag demo">DEMO</span> histórico de demonstração: {demo.join(', ')}.</>}
            </>}>
            {anyLoading && !chartItems.length ? <CompareSkeleton /> : chartItems.length ? (
              <div className={anyLoading ? 'cmp-refreshing' : undefined}>
                <PerformanceChart items={chartItems} hidden={hidden} onZoomValues={setZoomValues} />
                <ChartLegend items={chartItems} hidden={hidden} onToggle={toggle} values={zoomValues} />
              </div>
            ) : <div className="empty">Nenhum histórico disponível para esta seleção.</div>}
          </Panel>

          {newsSymbols.length > 0 && <div style={{ marginTop: 12 }}><AssetNews symbols={newsSymbols} /></div>}

          <div style={{ marginTop: 12 }}>
            <Panel flush title={<h2>Indicadores no período <span className="dim" style={{ fontWeight: 400 }}>· {periodLabel(period)}</span></h2>}
              right={<span className="best-badge" style={{ fontSize: 11 }}>melhor entre os ativos</span>}
              foot={`Volatilidade anualizada pelos retornos ${STEP_ADJ[step.label]}. Sharpe e % do CDI usam o CDI do mesmo período. Benchmarks são referência e não concorrem ao selo.`}>
              <MetricsComparisonTable items={computed} fundamentals={funds} quotes={quotes} step={step.label} />
            </Panel>
          </div>
        </>
      )}

      {saved.list.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <Panel flush title={<h2>Comparações salvas <span className="dim" style={{ fontWeight: 400 }}>· {saved.mode === 'cloud' ? 'na sua conta' : 'neste navegador'}</span></h2>}
            foot={saved.error}>
            <div className="cmp-saved">
              {saved.list.map((c) => (
                <div key={c.id} className="cmp-saved-row">
                  <Link to={linkFor(c)} className="link">{c.name}</Link>
                  <span className="dim">{[...c.benchmarks].join(', ') || 'sem benchmarks'}</span>
                  <button type="button" className="icon-btn" aria-label={'Remover ' + c.name} onClick={() => { void deleteComparison(c.id).catch(() => flash('Não foi possível remover. Tente de novo.')); }}><Icon name="trash" size={13} /></button>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}

const fmtDay = (t: number) => new Date(t * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
