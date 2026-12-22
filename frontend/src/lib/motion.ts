/**
 * Movimento contínuo da navegação: o site deve parecer uma superfície só, que o usuário rola
 * e atravessa, e não uma sequência de telas que piscam.
 *
 * - Rolagem com inércia: a roda do mouse move um alvo e a página desliza até ele.
 * - Progresso de leitura: uma linha fina na barra do topo mostra quanto da página já passou.
 * - Revelação ao rolar: blocos abaixo da dobra sobem e aparecem na medida da rolagem.
 * - Transição de telas: a troca de página é uma passagem (View Transitions), não um corte.
 * - Reordenação (FLIP): quando um ranking muda de ordem, as linhas deslizam até o lugar novo.
 *
 * Tudo respeita "reduzir movimento" do sistema. A inércia só vale para mouse: em telas de toque
 * a rolagem nativa já tem a sua.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';

const noop = () => {};
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => window.matchMedia('(pointer: fine)').matches;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/* ---------- Rolagem com inércia ---------- */

let stopInertia = noop;

/** Interrompe a rolagem animada (antes de um scrollTo programático, por exemplo). */
export function stopSmoothScroll() { stopInertia(); }

/** Algum elemento entre o alvo e a página rola sozinho nessa direção? Então a roda é dele. */
function nestedScroller(from: EventTarget | null, dy: number): boolean {
  for (let n = from instanceof Element ? from : null; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.position === 'fixed') return true; // menu lateral, janelas: comportamento nativo
    if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) {
      if (dy < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1) return true;
    }
  }
  return false;
}

function startSmoothScroll(): () => void {
  if (!finePointer() || reducedMotion()) return noop;
  const doc = document.documentElement;
  // constante de tempo da aproximação: ~95% do caminho em 3× esse valor
  const TAU = 105;
  let target = window.scrollY, current = target, written = -1, frame = 0, last = 0;

  const stop = () => { if (frame) cancelAnimationFrame(frame); frame = 0; last = 0; };
  stopInertia = stop;

  const tick = (t: number) => {
    const dt = Math.min(48, last ? t - last : 16);
    last = t;
    current += (target - current) * (1 - Math.exp(-dt / TAU));
    if (Math.abs(target - current) < 0.4) current = target;
    written = Math.round(current);
    window.scrollTo(0, current);
    if (current === target) stop();
    else frame = requestAnimationFrame(tick);
  };

  const onWheel = (e: WheelEvent) => {
    if (e.defaultPrevented || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (document.querySelector('.modal-bg')) return;
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
    if (!dy || nestedScroller(e.target, dy)) return;
    e.preventDefault();
    if (!frame) current = target = window.scrollY;
    target = Math.max(0, Math.min(doc.scrollHeight - window.innerHeight, target + dy));
    if (!frame) frame = requestAnimationFrame(tick);
  };
  // Teclado, barra de rolagem, âncora ou scrollTo de outro código: a página manda, a inércia sai.
  const onScroll = () => { if (frame && Math.abs(window.scrollY - written) > 2) stop(); };

  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('scroll', onScroll, { passive: true });
  return () => {
    stop();
    stopInertia = noop;
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('scroll', onScroll);
  };
}

/* ---------- Revelação ao rolar + progresso de leitura ---------- */

interface Pending { el: HTMLElement; stagger: number }

/** Blocos que entram em cena: filhos diretos do conteúdo, abrindo grades e fileiras de cards. */
function revealCandidates(root: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  const add = (el: Element) => {
    if (!(el instanceof HTMLElement)) return;
    if (el.matches('.grid, .stack, .cards')) { for (const c of el.children) add(c); return; }
    out.push(el);
  };
  for (const c of root.children) add(c);
  return out;
}

function startScrollEffects(): () => void {
  const doc = document.documentElement;
  const animate = !reducedMotion();
  const seen = new WeakSet<Element>();
  let pending: Pending[] = [];
  let frame = 0;

  const update = () => {
    frame = 0;
    const max = doc.scrollHeight - window.innerHeight;
    doc.style.setProperty('--scroll-progress', max > 4 ? clamp01(window.scrollY / max).toFixed(4) : '0');
    if (!pending.length) return;
    const vh = window.innerHeight;
    pending = pending.filter(({ el, stagger }) => {
      if (!el.isConnected) return false;
      // 0 quando o topo do bloco toca a borda de baixo; 1 depois de rolar ~32% da tela
      const p = clamp01((vh - el.getBoundingClientRect().top) / (vh * 0.32) - stagger * 0.14);
      if (p > 0.3) el.classList.add('rv-in');
      if (p >= 1) { el.style.removeProperty('--rv'); el.classList.add('rv-done'); return false; }
      el.style.setProperty('--rv', easeOutCubic(p).toFixed(3));
      return true;
    });
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };

  // Roda antes da pintura (microtarefa após o React aplicar o DOM): o bloco nunca aparece e some.
  const scan = () => {
    const root = document.getElementById('conteudo');
    if (!root || !animate) { schedule(); return; }
    const vh = window.innerHeight;
    let rowTop = NaN, stagger = 0;
    for (const el of revealCandidates(root)) {
      if (seen.has(el)) continue;
      seen.add(el);
      const top = el.getBoundingClientRect().top;
      if (top < vh * 0.92) continue; // já está na tela: fica com a entrada da página
      stagger = Math.abs(top - rowTop) < 4 ? stagger + 1 : 0; // vizinhos na mesma linha entram em cascata
      rowTop = top;
      el.classList.add('rv');
      el.style.setProperty('--rv', '0');
      pending.push({ el, stagger });
    }
    schedule();
  };

  const mo = new MutationObserver(scan);
  mo.observe(document.getElementById('root') ?? document.body, { childList: true, subtree: true });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  scan();
  return () => {
    mo.disconnect();
    if (frame) cancelAnimationFrame(frame);
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
  };
}

/** Liga rolagem com inércia, revelação e progresso. Devolve a função que desliga tudo. */
export function startMotion(): () => void {
  const a = startSmoothScroll();
  const b = startScrollEffects();
  return () => { a(); b(); };
}

/* ---------- Transição de telas ---------- */

type StartVT = (update: () => void) => unknown;

/** Aplica uma mudança de tela dentro de uma View Transition, quando o navegador suporta. */
export function withViewTransition(update: () => void) {
  const start = (document as Document & { startViewTransition?: StartVT }).startViewTransition;
  if (!start || reducedMotion()) { update(); return; }
  start.call(document, () => flushSync(update));
}

/** navigate() do roteador, com transição de tela. */
export function useTransitionNavigate() {
  const navigate = useNavigate();
  return useCallback((to: string) => withViewTransition(() => navigate(to)), [navigate]);
}

/**
 * Intercepta cliques em links internos e faz a navegação dentro de uma View Transition.
 * O preventDefault na captura faz o <Link> do roteador não navegar de novo; outros
 * onClick (fechar o menu no celular, por exemplo) continuam rodando.
 */
export function useViewTransitionLinks() {
  const go = useTransitionNavigate();
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname.startsWith('/api/')) return;
      if (url.pathname === window.location.pathname) return; // mesma tela (âncora): o roteador resolve
      e.preventDefault();
      go(url.pathname + url.search + url.hash);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [go]);
}

/* ---------- Reordenação (FLIP) ---------- */

/**
 * Mede a posição de cada [data-flip] depois de cada renderização e, se um item mudou de lugar,
 * anima do lugar antigo até o novo (First, Last, Invert, Play). Itens novos aparecem com fade.
 */
export function useFlip(ref: RefObject<HTMLElement | null>, order: string) {
  const positions = useRef(new Map<string, number>());
  const mounted = useRef(false);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const base = root.getBoundingClientRect().top;
    const next = new Map<string, number>();
    const moves: [HTMLElement, number | null][] = [];
    root.querySelectorAll<HTMLElement>('[data-flip]').forEach((el) => {
      const key = el.dataset.flip!;
      const y = el.getBoundingClientRect().top - base;
      next.set(key, y);
      const old = positions.current.get(key);
      if (old == null) { if (mounted.current) moves.push([el, null]); }
      else if (Math.abs(old - y) > 1) moves.push([el, old - y]);
    });
    positions.current = next;
    mounted.current = true;
    if (!moves.length || reducedMotion()) return;
    for (const [el, dy] of moves) {
      el.animate(
        dy == null ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
        { duration: dy == null ? 320 : 520, easing: 'cubic-bezier(.2, .8, .2, 1)' },
      );
    }
  }, [order]); // eslint-disable-line react-hooks/exhaustive-deps -- medir as linhas custa caro: só quando a ordem muda
}
