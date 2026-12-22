import { usePageMeta } from '../lib/pageMeta';
import { BR_ETFS, US_ETFS } from '../data/universe';
import { C } from '../components/AssetTable';
import { MarketExplorer } from '../components/MarketExplorer';
import { DemoNotice, UpdatedAt } from '../components/ui';

export default function ETFs() {
  usePageMeta('ETFs', 'ETFs negociados na B3 e nos EUA: todos os fundos de índice da B3, com preço, variação do dia, 30 dias e 12 meses, volume, gestora, rendimentos e patrimônio.');
  const cols = (cur: string, b3 = false) => [C.ticker(), C.sector('Categoria'), ...(b3 ? [C.manager()] : []), C.price(`Preço (${cur})`), C.change(), C.perf(21, '30 dias'), C.perf(252, '12 meses'), C.volume(`Volume (${cur})`), ...(b3 ? [C.dy('DY 12m'), C.mcap('Patrimônio')] : []), C.star()];
  const foot = <span>Patrimônio e gestora: cadastro da CVM. DY 12m: rendimentos pagos em 12 meses sobre o preço atual; “—” quando não há registro de pagamento. Clique no cabeçalho para ordenar.</span>;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>ETFs</h1>
          <div className="sub">Fundos de índice negociados na B3 e nos EUA · <UpdatedAt /></div>
        </div>
      </div>
      <DemoNotice />
      <MarketExplorer
        foot={foot}
        liquidity={[['alta', 'Alta (≥ 10 mi/dia)', 1e7, Infinity], ['media', 'Média (1–10 mi)', 1e6, 1e7], ['baixa', 'Baixa (< 1 mi)', 0, 1e6]]}
        categories={[
          { id: 'br', label: 'ETFs na B3 (BRL)', assets: BR_ETFS, columns: cols('R$', true) },
          { id: 'us', label: 'ETFs nos EUA (USD)', assets: US_ETFS, columns: cols('US$') },
        ]}
      />
    </>
  );
}
