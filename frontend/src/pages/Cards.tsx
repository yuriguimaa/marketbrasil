import { useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { usePageMeta } from '../lib/pageMeta';
import { Panel } from '../components/ui';
import { BANK_COMPARISON, COMMON_BENEFITS, XP_CARDS, type CreditCard } from '../data/cards';

/**
 * Cartões XP Visa Infinite: o leque de cartões é o seletor. O escolhido vem para a frente,
 * os outros recuam para os lados, e a ficha dele entra em blocos escalonados.
 */
const BANK_ROWS = [['Recompensa', 'reward'], ['Anuidade', 'annualFee'], ['Salas VIP', 'lounges'], ['Limite', 'limit']] as const;

export default function Cards() {
  usePageMeta('Cartões XP', 'Linha XP Visa Infinite: elegibilidade, investback, salas VIP e anuidade de cada cartão, e o comparativo com Itaú Personnalité e Santander Select.');
  // dir: sentido da passagem (1 = para a direita da fila); turns conta as trocas, para o giro não tocar no primeiro paint
  const [state, setState] = useState({ selected: 1, dir: 1, turns: 0, flipped: false });
  const { selected, dir, turns, flipped } = state;
  const card = XP_CARDS[selected];
  const select = (i: number) => setState((s) => i === s.selected ? s
    : { selected: i, dir: i > s.selected ? 1 : -1, turns: s.turns + 1, flipped: false });
  const flip = () => setState((s) => ({ ...s, flipped: !s.flipped }));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Cartões XP</h1>
          <div className="sub">Linha Visa Infinite · anuidade zero · cashback que volta investido</div>
        </div>
      </div>

      <section className="panel cx-hero cx-motion">
        <div className="cx-hero-text">
          <span className="cx-eyebrow">Cartões XP Visa Infinite</span>
          <h2>Anuidade zero. Investback de verdade.</h2>
          <p>Em vez de pontos que expiram, o cashback das compras cai no Fundo Investback e rende todo dia.</p>
        </div>
        <CardDeck selected={selected} dir={dir} turns={turns} flipped={flipped} onSelect={select} onFlip={flip} />
        <div className="cx-dots" role="tablist" aria-label="Escolha o cartão">
          {XP_CARDS.map((c, i) => (
            <button key={c.id} type="button" role="tab" aria-selected={i === selected} aria-controls="cx-detail"
              className="cx-dot" onClick={() => select(i)}>{c.name.replace('XP ', '')}</button>
          ))}
        </div>
      </section>

      <CardDetail key={card.id} card={card} dir={dir} />

      <div style={{ marginTop: 12 }}>
        <Panel title="Benefícios comuns a toda a linha">
          <ul className="cx-benefits">
            {COMMON_BENEFITS.map((b) => <li key={b}><span aria-hidden="true">✓</span>{b}</li>)}
          </ul>
        </Panel>
      </div>

      <div style={{ marginTop: 12 }}>
        <Panel flush title="XP vs. bancos tradicionais"
          foot="Dados de referência; condições, elegibilidade e benefícios podem mudar. Confirme com a XP e com cada banco antes de contratar.">
          <div className="cx-banks">
            {BANK_COMPARISON.map((b) => (
              <article key={b.bank} className={'cx-bank' + (b.recommended ? ' best' : '')}>
                {b.recommended && <span className="cx-bank-flag">Recomendado</span>}
                <header className="cx-bank-head">
                  <span className="cx-bank-mono" aria-hidden="true">{b.bank.slice(0, 2).toUpperCase()}</span>
                  <span><b>{b.bank}</b><small>{b.audience}</small></span>
                </header>
                {BANK_ROWS.map(([label, key]) => (
                  <div key={key} className="cx-bank-row"><span>{label}</span><b>{b[key]}</b></div>
                ))}
              </article>
            ))}
          </div>
          <div className="cx-when">
            <div className="cx-when-card xp">
              <span className="cx-when-icon" aria-hidden="true">✓</span>
              <div><span className="cx-eyebrow up">Quando a XP faz mais sentido</span><p>Investidor que quer simplicidade: Visa Infinite sem anuidade e cashback que volta para os investimentos e cresce com juros compostos. Melhor ainda para quem já concentra o patrimônio na XP.</p></div>
            </div>
            <div className="cx-when-card">
              <span className="cx-when-icon" aria-hidden="true">✈</span>
              <div><span className="cx-eyebrow">Quando olhar os bancos</span><p>Quem domina milhas e transferências bonificadas para voar de executiva, ou quem tem renda alta e pouco patrimônio investido e precisa de um limite maior.</p></div>
            </div>
          </div>
        </Panel>
      </div>
    </>
  );
}

function CardDeck({ selected, dir, turns, flipped, onSelect, onFlip }: {
  selected: number; dir: number; turns: number; flipped: boolean; onSelect: (i: number) => void; onFlip: () => void;
}) {
  const deck = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; id: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  const go = (i: number) => onSelect(Math.max(0, Math.min(XP_CARDS.length - 1, i)));

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(selected + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(selected - 1); }
  };
  // arrastar para os lados passa o cartão; os cartões seguem o dedo e assentam ao soltar
  const setDx = (dx: number) => deck.current?.style.setProperty('--drag', `${dx}px`);
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, id: e.pointerId, moved: false };
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 6) return;
    if (!d.moved) {
      d.moved = true; setDragging(true);
      // o ponteiro pode já ter sido solto (toque muito rápido): sem captura, o arraste segue igual
      try { deck.current?.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
    }
    // resistência nas pontas
    const atEdge = (dx > 0 && selected === 0) || (dx < 0 && selected === XP_CARDS.length - 1);
    setDx(atEdge ? dx * 0.25 : dx);
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    const dx = e.clientX - d.x;
    justDragged.current = true;
    setTimeout(() => { justDragged.current = false; }, 0);
    setDragging(false);
    setDx(0);
    if (Math.abs(dx) > 50) go(selected + (dx < 0 ? 1 : -1));
  };
  // um clique logo após arrastar não deve escolher o cartão que estava embaixo do ponteiro
  const onClickCapture = (e: ReactMouseEvent) => { if (justDragged.current) e.stopPropagation(); };

  return (
    <div ref={deck} className="cx-deck" data-dragging={dragging} style={{ '--sd': dir } as CSSProperties} onKeyDown={onKey}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onClickCapture={onClickCapture}>
      {XP_CARDS.map((c, i) => (
        <DeckCard key={c.id} card={c} offset={i - selected} spin={i === selected ? turns : 0}
          flipped={i === selected && flipped} onSelect={() => (i === selected ? onFlip() : go(i))} />
      ))}
    </div>
  );
}

/**
 * Um cartão do leque. `offset` é a distância até o escolhido (0 = na frente).
 * Camadas: botão (posição no leque) > giro de chegada > inclinação no ponteiro > virada frente/verso.
 */
function DeckCard({ card, offset, spin, flipped, onSelect }: {
  card: CreditCard; offset: number; spin: number; flipped: boolean; onSelect: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const active = offset === 0;
  const onMove = (e: PointerEvent) => {
    const el = ref.current;
    if (!el || !active || e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--tx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    el.style.setProperty('--ty', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  };
  const onLeave = () => { ref.current?.style.setProperty('--tx', '0'); ref.current?.style.setProperty('--ty', '0'); };
  const short = card.name.replace('XP Visa Infinite', 'Infinite').replace('XP ', '');

  return (
    <button ref={ref} type="button" className={'cx-card ' + card.finish} data-active={active} data-flipped={flipped}
      style={{ '--o': offset, '--abs': Math.abs(offset) } as CSSProperties}
      aria-label={active ? `${card.name}: ${flipped ? 'mostrar a frente' : 'virar o cartão'}` : `Escolher ${card.name}`}
      tabIndex={active ? 0 : -1} onClick={onSelect} onPointerMove={onMove} onPointerLeave={onLeave}>
      {/* a key muda a cada troca: remonta e o giro de chegada toca de novo */}
      <span key={spin} className={'cx-spin' + (spin > 0 ? ' go' : '')}>
        <span className="cx-tilt">
          <span className="cx-flip">
            <span className="cx-card-face cx-front">
              <span className="cx-card-top"><b>VISA</b><i>Infinite</i><span className="cx-chip" /></span>
              <span className="cx-card-bottom"><span className="cx-mark">XP</span><span className="cx-card-name">{short}</span></span>
              <span className="cx-shine" />
            </span>
            <span className="cx-card-face cx-back" aria-hidden="true">
              <span className="cx-stripe" />
              <span className="cx-back-body">
                <span className="cx-sign">{card.name}</span>
                <span className="cx-back-row"><small>Investback</small>{card.investback}</span>
                <span className="cx-back-row"><small>Salas VIP</small>{card.lounges}</span>
              </span>
              <span className="cx-back-hint">clique para voltar</span>
            </span>
          </span>
        </span>
      </span>
      {card.popular && <span className="cx-pop">Mais popular</span>}
      {active && <span className="cx-flip-hint" aria-hidden="true">{flipped ? 'clique para ver a frente' : 'clique para virar'}</span>}
    </button>
  );
}

function CardDetail({ card, dir }: { card: CreditCard; dir: number }) {
  const facts: [string, string][] = [['Elegibilidade', card.eligibility], ['Investback', card.investback], ['Salas VIP', card.lounges], ['Anuidade', card.annualFee]];
  return (
    <section id="cx-detail" className="panel cx-detail cx-motion" role="tabpanel" aria-live="polite" style={{ '--dir': dir } as CSSProperties}>
      <div className="cx-rise cx-detail-head">
        <span className="cx-eyebrow">{card.material} · {card.tier}</span>
        <h2><Scramble text={card.name} /></h2>
        <p>{card.fit}</p>
      </div>
      <div className="cx-facts">
        {facts.map(([k, v]) => (
          <div key={k} className="cx-rise cx-fact"><span>{k}</span><b><Scramble text={v} delay={120} /></b></div>
        ))}
      </div>
      <ul className="cx-rise cx-highlights">
        {card.highlights.map((h) => <li key={h}>{h}</li>)}
      </ul>
    </section>
  );
}

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789%$#';

/**
 * "Embaralhar letras": o texto nasce com caracteres sorteados que se acertam da esquerda
 * para a direita. Leitores de tela recebem o texto final direto.
 */
function Scramble({ text, delay = 0, duration = 650 }: { text: string; delay?: number; duration?: number }) {
  const [out, setOut] = useState(text);
  useEffect(() => {
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - start) / duration));
      const fixed = Math.floor(p * text.length);
      setOut(text.split('').map((ch, i) => (i < fixed || ch === ' ' ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join(''));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, delay, duration]);
  return <span className="cx-scramble" aria-label={text}><span aria-hidden="true">{out}</span></span>;
}
