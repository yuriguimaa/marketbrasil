import { useEffect, useState } from 'react';
import { useAssetNews } from '../services/assetNews';
import { NewsRow } from './NewsList';
import { Panel, Seg } from './ui';

/**
 * Notícias dos ativos escolhidos, vindas dos portais financeiros. Com mais de um ativo, dá para ver
 * as de todos juntas ou de um só, e cada notícia mostra a que ativo se refere.
 */
export function AssetNews({ symbols, step = 6, compact = false }: { symbols: string[]; step?: number; compact?: boolean }) {
  const [only, setOnly] = useState('');
  const [shown, setShown] = useState(step);
  const key = symbols.join(',');
  useEffect(() => { setOnly(''); setShown(step); }, [key, step]);
  const picked = symbols.includes(only) ? only : '';
  const { items, loading, failed } = useAssetNews(symbols);
  const list = picked ? items.filter((n) => n.about.includes(picked)) : items;
  const many = symbols.length > 1;
  const label = many ? (picked || 'os ativos escolhidos') : symbols[0];
  return (
    <div className="asset-news">
    <Panel flush bodyClass="asset-news-list"
      title={<h2>{many ? 'Notícias dos ativos' : `Notícias de ${symbols[0]}`}</h2>}
      right={many ? <Seg value={picked} options={[['', 'Todas'], ...symbols.map((s): [string, string] => [s, s])]} onChange={(v) => { setOnly(v); setShown(step); }} /> : undefined}
      foot="InfoMoney, Money Times, Seu Dinheiro, Exame e E-Investidor. A notícia abre no site do portal.">
        {list.slice(0, shown).map((n) => (
          <NewsRow key={n.id + n.source} n={n} compact={compact}
            badges={many && !picked ? <div className="asset-news-tags">{n.about.map((s) => <span key={s} className="tag">{s}</span>)}</div> : undefined} />
        ))}
        {!list.length && (
          <div className="empty" role="status">
            {loading ? 'Carregando notícias…' : failed ? 'Não foi possível carregar as notícias agora. Tente de novo em instantes.' : `Nenhuma notícia sobre ${label} nos últimos 6 meses nos portais acompanhados.`}
          </div>
        )}
        {list.length > shown && <div className="asset-news-more"><button type="button" className="btn sm" onClick={() => setShown((n) => n + step)}>Ver mais notícias</button></div>}
    </Panel>
    </div>
  );
}
