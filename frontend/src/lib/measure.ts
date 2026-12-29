import type { IChartApi } from 'lightweight-charts';

/** Trecho marcado, em posições do eixo do tempo, sempre da esquerda para a direita. */
export interface Span { from: number; to: number }

const day = (t: number, year: boolean) => new Date(t * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
const hour = (t: number) => new Date(t * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

/** "13:40 – 16:40", "24/12 08:00 – 28/12 12:00" ou "01/12/2026 – 28/12/2026" (horários já no fuso do mercado). */
export function spanLabel(from: number, to: number, intraday: boolean) {
  if (!intraday) return `${day(from, true)} – ${day(to, true)}`;
  if (day(from, true) === day(to, true)) return `${hour(from)} – ${hour(to)}`;
  return `${day(from, false)} ${hour(from)} – ${day(to, false)} ${hour(to)}`;
}

/** Rendimento entre dois pontos de uma curva de rentabilidade acumulada (em %). */
export const returnBetween = (from: number, to: number) => ((1 + to / 100) / (1 + from / 100) - 1) * 100;

const DRAG_PX = 4;
const HOLD_MS = 280;

/**
 * Clicar e arrastar marca um período (no toque: segurar e arrastar). A marcação fica até o próximo
 * clique ou Esc. Ctrl ou Shift + arrastar move o gráfico (veja pan.ts), papel que antes era do arrastar simples.
 */
export function attachMeasure(el: HTMLElement, chart: IChartApi, lastIndex: () => number, onSpan: (s: Span | null) => void) {
  const ts = chart.timeScale();
  let startX = 0;
  let mode: 'idle' | 'pressed' | 'drag' = 'idle';
  let hold: ReturnType<typeof setTimeout> | undefined;
  let touching = false;
  let shown = false;

  const emit = (s: Span | null) => { if (s || shown) { shown = !!s; onSpan(s); } };
  const localX = (clientX: number) => Math.max(0, Math.min(ts.width() - 1, clientX - el.getBoundingClientRect().left));
  const inPane = (cx: number, cy: number) => {
    const r = el.getBoundingClientRect();
    return cx - r.left < ts.width() && cy - r.top < r.height - ts.height();
  };
  const indexAt = (x: number) => Math.max(0, Math.min(lastIndex(), Math.round(ts.coordinateToLogical(x) ?? 0)));
  const drag = (clientX: number) => {
    const a = indexAt(startX), b = indexAt(localX(clientX));
    emit(a === b ? null : { from: Math.min(a, b), to: Math.max(a, b) });
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    // definido antes de a biblioteca receber o clique: só com Shift o arrastar move o gráfico
    chart.applyOptions({ handleScroll: { pressedMouseMove: e.shiftKey } });
    if (e.shiftKey || e.ctrlKey || !inPane(e.clientX, e.clientY)) return;
    mode = 'pressed';
    startX = localX(e.clientX);
  };
  const onMove = (e: PointerEvent) => {
    if (mode === 'idle' || e.pointerType === 'touch') return;
    if (!(e.buttons & 1)) { mode = 'idle'; return; } // soltou fora da janela
    if (mode === 'pressed' && Math.abs(localX(e.clientX) - startX) < DRAG_PX) return;
    mode = 'drag';
    drag(e.clientX);
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (mode === 'pressed') emit(null); // clique simples limpa a marcação
    mode = 'idle';
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { mode = 'idle'; emit(null); } };

  const endTouch = () => { clearTimeout(hold); touching = false; };
  const onTouchStart = (e: TouchEvent) => {
    endTouch();
    const t = e.touches[0];
    if (e.touches.length !== 1 || !inPane(t.clientX, t.clientY)) return;
    emit(null);
    const y0 = t.clientY, x0 = t.clientX;
    startX = localX(x0);
    startY = y0;
    startClientX = x0;
    hold = setTimeout(() => { touching = true; }, HOLD_MS);
  };
  let startY = 0, startClientX = 0;
  const onTouchMove = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!touching) {
      // mexeu antes de segurar: é rolagem da página ou do gráfico
      if (Math.hypot(t.clientX - startClientX, t.clientY - startY) > 8) clearTimeout(hold);
      return;
    }
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    drag(t.clientX);
  };
  const onMenu = (e: Event) => { if (touching) e.preventDefault(); };

  chart.applyOptions({ handleScroll: { pressedMouseMove: false } });
  el.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('keydown', onKey);
  el.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
  el.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
  el.addEventListener('touchend', endTouch, true);
  el.addEventListener('touchcancel', endTouch, true);
  el.addEventListener('contextmenu', onMenu);
  return () => {
    endTouch();
    el.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('keydown', onKey);
    el.removeEventListener('touchstart', onTouchStart, true);
    el.removeEventListener('touchmove', onTouchMove, true);
    el.removeEventListener('touchend', endTouch, true);
    el.removeEventListener('touchcancel', endTouch, true);
    el.removeEventListener('contextmenu', onMenu);
  };
}
