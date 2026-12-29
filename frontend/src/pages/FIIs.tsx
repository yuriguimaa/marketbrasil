import { usePageMeta } from '../lib/pageMeta';
import { BR_FIIS } from '../data/universe';
import { C } from '../components/AssetTable';
import { MarketExplorer } from '../components/MarketExplorer';
import { DayMovers } from '../components/MarketWidgets';
import { DemoNotice, UpdatedAt } from '../components/ui';

/** Fundos listados que não são imobiliários têm aba própria. */
const OTHER_KINDS = ['Fiagro', 'FI-Infra', 'FIP'];
const ofKind = (kind: string) => BR_FIIS.filter((a) => a.sector === kind);
const REAL_ESTATE = BR_FIIS.filter((a) => !OTHER_KINDS.includes(a.sector ?? ''));
const FIAGROS = ofKind('Fiagro');
const INFRA = ofKind('FI-Infra');
const FIPS = ofKind('FIP');

export default function FIIs() {
  usePageMeta('FIIs', 'Fundos imobiliários, Fiagros, FI-Infras e FIPs negociados na B3, com preço, variação do dia, 30 dias e 12 meses, volume, segmento e dividend yield.');
  const columns = [C.ticker(), C.sector('Segmento'), C.price('Preço (R$)'), C.change(), C.perf(21, '30 dias'), C.perf(252, '12 meses'), C.volume('Volume (R$)'), C.high(), C.low(), C.dy('DY 12m'), C.star()];
  return (
    <>
      <div className="page-head">
        <div>
          <h1>FIIs <span className="tag br">B3 · BRL</span></h1>
          <div className="sub">Fundos imobiliários, Fiagros, FI-Infras e FIPs negociados na B3 · <UpdatedAt /></div>
        </div>
      </div>
      <DemoNotice />
      <DayMovers groups={[['fiis', 'FIIs', REAL_ESTATE], ['fiagros', 'Fiagros', FIAGROS], ['infra', 'FI-Infras', INFRA]]} />
      <div style={{ marginTop: 12 }}>
        <MarketExplorer
          foot={<span>DY 12m: rendimentos pagos em 12 meses sobre o preço atual; “—” quando falta registro confiável dos pagamentos. Clique no cabeçalho para ordenar.</span>}
          liquidity={[['alta', 'Alta (≥ R$ 5 mi/dia)', 5e6, Infinity], ['media', 'Média (R$ 500 mil–5 mi)', 5e5, 5e6], ['baixa', 'Baixa (< R$ 500 mil)', 0, 5e5]]}
          categories={[
            { id: 'todos', label: 'Todos', assets: BR_FIIS, columns },
            { id: 'fiis', label: 'Imobiliários', assets: REAL_ESTATE, columns },
            { id: 'fiagros', label: 'Fiagros', assets: FIAGROS, columns },
            { id: 'infra', label: 'FI-Infras', assets: INFRA, columns },
            { id: 'fips', label: 'FIPs', assets: FIPS, columns },
          ]}
        />
      </div>
    </>
  );
}
