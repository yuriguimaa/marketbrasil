import { useEffect, useMemo, useRef, useState } from 'react';
import { ALL_ASSETS, CLASS_LABEL, getAsset } from '../../data/universe';
import { getFund, isFundId } from '../../data/funds';
import { searchFunds } from '../../services/funds';
import type { Asset } from '../../types';
import { XpTag } from '../funds/FundTable';
import { Seg } from '../ui';

const SCOPES = ['Tudo', 'Fundos', 'Fundos XP', 'ETFs', 'Bolsa e cripto'] as const;
type Scope = typeof SCOPES[number];

/** Ações, ETFs, criptos e índices que batem com o texto; os fundos vêm à parte, do backend. */
export function matchAssets(q: string): Asset[] {
  const t = plain(q.trim());
  const list = ALL_ASSETS.filter((a) => a.cls !== 'fund');
  if (!t) return list;
  const words = t.split(/\s+/);
  const rank = (a: Asset) => (a.symbol.toLowerCase().startsWith(t) ? 0 : 1);
  return list.filter((a) => { const text = plain(`${a.symbol} ${a.name} ${CLASS_LABEL[a.cls]} ${a.sector ?? ''}`); return words.every((w) => text.includes(w)); })
    .sort((a, b) => rank(a) - rank(b));
}
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

interface FundsState { rows: Asset[]; total: number; offset: number; status: 'loading' | 'ready' | 'error' }
const EMPTY: FundsState = { rows: [], total: 0, offset: 0, status: 'loading' };

/**
 * Escolha de ativos do comparador. Abre ao clicar, já com os fundos do site, e continua aberta
 * depois de cada escolha para montar a comparação de uma vez.
 */
export function ComparePicker({ onPick, exclude, placeholder }: { onPick: (symbol: string) => void; exclude: string[]; placeholder: string }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>('Tudo');
  const [sel, setSel] = useState(0);
  const [funds, setFunds] = useState<FundsState>(EMPTY);
  const [retry, setRetry] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const request = useRef(0); // descarta respostas de buscas antigas
  const withFunds = scope !== 'Bolsa e cripto' && scope !== 'ETFs';

  const load = (offset: number) => {
    const id = ++request.current;
    setFunds((p) => (offset ? { ...p, status: 'loading' } : EMPTY));
    searchFunds({ q, category: '', risk: '', liquidity: '', xp: scope === 'Fundos XP' }, { key: 'netWorth', dir: -1 }, offset).then(
      (r) => {
        if (id !== request.current) return;
        const next = r.rows.map(({ f }) => getAsset(f.symbol)).filter((a): a is Asset => !!a);
        setFunds((p) => ({ rows: offset ? [...p.rows, ...next] : next, total: r.total, offset: offset + r.rows.length, status: 'ready' }));
      },
      () => { if (id === request.current) setFunds((p) => ({ ...p, status: 'error' })); },
    );
  };
  useEffect(() => {
    if (!open || !withFunds) return;
    setFunds(EMPTY);
    const t = setTimeout(() => load(0), q ? 250 : 0);
    return () => { clearTimeout(t); request.current++; };
  }, [open, q, scope, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSel(0); list.current?.scrollTo(0, 0); }, [q, scope]);

  const taken = exclude.join(',');
  const local = useMemo(() => {
    if (scope === 'Fundos' || scope === 'Fundos XP') return [];
    if (scope === 'Tudo' && !q.trim()) return []; // sem busca, a lista abre pelos fundos
    const found = matchAssets(q).filter((a) => !exclude.includes(a.symbol));
    if (scope === 'ETFs') return found.filter((a) => a.cls === 'etf');
    return scope === 'Tudo' ? found.slice(0, 12) : found;
  }, [q, scope, taken]); // eslint-disable-line react-hooks/exhaustive-deps
  const fundRows = withFunds ? funds.rows.filter((a) => !exclude.includes(a.symbol)) : [];
  const res = [...local, ...fundRows];
  const cur = Math.min(sel, res.length - 1);
  const loading = withFunds && funds.status === 'loading';
  const failed = withFunds && funds.status === 'error';

  const more = () => { if (withFunds && funds.status === 'ready' && funds.offset < funds.total) load(funds.offset); };
  const pick = (a: Asset) => { onPick(a.symbol); setQ(''); setSel(0); input.current?.focus(); };
  const move = (i: number) => {
    const n = Math.max(0, Math.min(i, res.length - 1));
    setSel(n);
    list.current?.querySelector(`[data-i="${n}"]`)?.scrollIntoView({ block: 'nearest' });
    if (n >= res.length - 3) more();
  };

  const row = (a: Asset, i: number) => {
    const f = isFundId(a.symbol) ? getFund(a.symbol) : undefined;
    return (
      <button key={a.symbol} id={'cmp-opt-' + i} data-i={i} type="button" role="option" aria-selected={i === cur} tabIndex={-1}
        className={i === cur ? 'sel' : ''} title={a.name} onClick={() => pick(a)}>
        <b>{a.cls === 'fund' ? 'Fundo' : a.symbol}{f?.xp && <XpTag />}</b>
        <span className="cmp-pick-name">{a.name}</span>
        <span className="dim">{f?.live && f.quota == null ? 'sem cota diária' : a.cls === 'fund' ? '' : CLASS_LABEL[a.cls]}</span>
      </button>
    );
  };

  return (
    <div className="search cmp-search">
      <input ref={input} className="input" value={q} placeholder={placeholder} aria-label={placeholder}
        role="combobox" aria-expanded={open} aria-controls="cmp-options" aria-autocomplete="list" aria-activedescendant={open && cur >= 0 ? 'cmp-opt-' + cur : undefined}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={() => setOpen(false)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); if (open) move(cur + 1); else setOpen(true); }
          if (e.key === 'ArrowUp') { e.preventDefault(); move(cur - 1); }
          if (e.key === 'Enter' && open && res[cur]) { e.preventDefault(); pick(res[cur]); }
          if (e.key === 'Escape') setOpen(false);
        }} />
      {open && (
        // o mousedown não tira o foco do campo: a lista só fecha ao clicar fora
        <div className="search-results cmp-pick" onMouseDown={(e) => e.preventDefault()}>
          <div className="cmp-pick-head"><Seg<Scope> value={scope} options={[...SCOPES]} onChange={setScope} /></div>
          <div className="cmp-pick-list" id="cmp-options" role="listbox" aria-label="Ativos e fundos" ref={list} data-lenis-prevent
            onScroll={(e) => { const el = e.currentTarget; if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) more(); }}>
            {local.map(row)}
            {fundRows.length > 0 && <div className="cmp-pick-sec" role="presentation">Fundos de investimento · {funds.total.toLocaleString('pt-BR')}</div>}
            {fundRows.map((a, i) => row(a, local.length + i))}
            {loading && <div className="cmp-pick-msg" role="status">Carregando fundos…</div>}
            {failed && <div className="cmp-pick-msg" role="alert">Não foi possível carregar os fundos. <button type="button" className="btn sm" onClick={() => setRetry((n) => n + 1)}>Tentar de novo</button></div>}
            {!loading && !failed && !res.length && <div className="cmp-pick-msg">Nenhum ativo encontrado{q.trim() ? ` para “${q.trim()}”` : ''}.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
