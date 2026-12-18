import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useHeldAssets } from '../services/holdings';
import { KIND_LABEL, loadPortfolioNews, NEWS_GROUPS, RELEVANCE_LABEL, selectNews, type NewsGroup, type NewsSort } from '../services/portfolioNews';
import type { PortfolioNewsItem } from '../types';
import { B3Import } from './B3Import';
import { Icon } from './Icon';
import { NewsRow } from './NewsList';
import { Seg } from './ui';

const REFRESH_MS = 5 * 60_000;

/** Notícia com os ativos que ela afeta, o assunto e a relevância. */
export function PortfolioNewsRow({ n }: { n: PortfolioNewsItem }) {
  return (
    <NewsRow n={{ ...n, category: KIND_LABEL[n.kind] }} badges={
      <div className="pn-badges">
        {n.matched.map((s) => <span key={s} className="tag pn-asset">{s}</span>)}
        <span className={'pn-rel ' + n.relevance}><i aria-hidden="true" />{RELEVANCE_LABEL[n.relevance]}</span>
      </div>
    } />
  );
}

/** Conteúdo da aba "Minha Carteira" em Notícias. */
export function PortfolioNews() {
  const { assets, txs, setTxs, loading, error } = useHeldAssets();
  const [items, setItems] = useState<PortfolioNewsItem[] | null>(null);
  const [group, setGroup] = useState<NewsGroup>('all');
  const [sort, setSort] = useState<NewsSort>('recent');
  const [samples, setSamples] = useState(true);
  const [importing, setImporting] = useState(false);
  const key = assets.map((a) => a.symbol).join(',');

  useEffect(() => {
    if (!key) { setItems(null); return; }
    let alive = true;
    const load = () => loadPortfolioNews(assets).then((xs) => { if (alive) setItems(xs); });
    void load();
    const t = setInterval(load, REFRESH_MS);
    return () => { alive = false; clearInterval(t); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // os três grupos principais aparecem sempre; os demais, só se a carteira tiver
  const groups = NEWS_GROUPS.filter(([id, , cls]) => ['acoes', 'fiis', 'fundos'].includes(id) || assets.some((a) => cls.includes(a.cls)));
  const active = group === 'all' || groups.some(([id]) => id === group) ? group : 'all';
  const list = useMemo(() => selectNews(items ?? [], assets, active, sort, samples), [items, assets, active, sort, samples]);
  const label = NEWS_GROUPS.find(([id]) => id === active)?.[1];

  const modal = importing && (
    <B3Import existing={txs} onClose={() => setImporting(false)} onImport={(add) => { setTxs((x) => [...x, ...add]); setImporting(false); }} />
  );

  if (loading) return <div className="empty" role="status">Carregando sua carteira…</div>;
  if (error && !assets.length) return <div className="empty" role="alert">{error}</div>;
  if (!assets.length) {
    return (
      <>
        <div className="pn-empty">
          <span className="cmp-empty-ico"><Icon name="wallet" size={22} /></span>
          <h2>Notícias só do que você tem</h2>
          <p>Receba apenas notícias e fatos relevantes que impactam os ativos da sua carteira.</p>
          <button className="btn primary" onClick={() => setImporting(true)}><Icon name="link" size={14} />Conectar B3</button>
          <span className="dim">Você importa a planilha da Área do Investidor. Ela é lida no seu navegador. Se preferir, <Link className="link" to="/carteira">cadastre os ativos à mão</Link>.</span>
        </div>
        {modal}
      </>
    );
  }

  return (
    <>
      <div className="pn-bar">
        <div className="pn-chips" role="group" aria-label="Filtrar por tipo de ativo">
          {([['all', 'Todos os ativos'], ...groups] as [NewsGroup, string][]).map(([id, l]) => (
            <button key={id} type="button" className={'chip' + (active === id ? ' on' : '')} aria-pressed={active === id} onClick={() => setGroup(id)}>{l}</button>
          ))}
        </div>
        <Seg<NewsSort> value={sort} options={[['recent', 'Mais recentes'], ['relevant', 'Mais relevantes']]} onChange={setSort} />
      </div>
      <div className="pn-sub">
        <span>{assets.length} {assets.length === 1 ? 'ativo' : 'ativos'} na carteira · <button type="button" className="link" onClick={() => setImporting(true)}>Atualizar pela B3</button></span>
        <label><input type="checkbox" checked={samples} onChange={(e) => setSamples(e.target.checked)} />Mostrar exemplos</label>
      </div>
      {samples && <div className="notice pn-notice"><b>Exemplos incluídos</b><span>As manchetes dos portais são reais. Os itens com o selo EXEMPLO simulam fatos relevantes e comunicados, até a fonte oficial ser conectada.</span></div>}
      {!items ? <div className="empty" role="status">Buscando notícias da sua carteira…</div>
        : list.length ? list.map((n) => <PortfolioNewsRow key={n.id} n={n} />)
        : <div className="empty">{active === 'all' ? 'Nenhuma notícia recente sobre os ativos da sua carteira.' : assets.some((a) => groups.find(([id]) => id === active)?.[2].includes(a.cls)) ? `Nenhuma notícia recente em ${label}.` : `Sua carteira não tem ${label}.`}</div>}
      {modal}
    </>
  );
}
