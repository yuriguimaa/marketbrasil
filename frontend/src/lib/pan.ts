import type { AutoscaleInfo, IChartApi, ISeriesApi, SeriesType } from 'lightweight-charts';

interface Opts {
  /** Séries da escala de preços: com elas o gráfico também anda para cima e para baixo. Sem elas, só no tempo. */
  series?: ISeriesApi<SeriesType>[];
  onMove?: () => void;
}

/**
 * Ctrl + arrastar (com o botão esquerdo ou o direito) move o gráfico, em qualquer um dos elementos dados (o gráfico e seus
 * sub-gráficos). A biblioteca não arrasta com o direito, por isso o movimento é feito aqui.
 * Duplo clique volta ao enquadramento inicial.
 */
export function attachPan(els: (HTMLElement | null)[], chart: IChartApi, { series = [], onMove }: Opts = {}) {
  const ts = chart.timeScale();
  const nodes = els.filter((e): e is HTMLElement => !!e);
  let start: { x: number; y: number; pos: number; perBar: number; perPx: number; min: number; max: number } | null = null;
  let active: HTMLElement | null = null;
  let noMenu = false;
  let held = 0; // botão que começou o movimento, como em `buttons`
  let frozen: { min: number; max: number } | null = null;

  const setRange = (r: typeof frozen) => {
    const was = frozen;
    frozen = r;
    if (!r && !was) return;
    const autoscaleInfoProvider = r
      ? (): AutoscaleInfo => ({ priceRange: { minValue: r.min, maxValue: r.max } })
      : (base: () => AutoscaleInfo | null) => base();
    series.forEach((s) => s.applyOptions({ autoscaleInfoProvider }));
  };

  const onDown = (e: PointerEvent) => {
    noMenu = false;
    if (e.pointerType === 'touch' || (e.button !== 0 && e.button !== 2) || !e.ctrlKey) return;
    const view = ts.getVisibleLogicalRange();
    if (!view) return;
    noMenu = true;
    held = e.button === 2 ? 2 : 1;
    e.preventDefault();
    active = e.currentTarget as HTMLElement;
    active.classList.add('panning');
    // com o período inteiro na tela as bordas presas não deixariam o gráfico sair do lugar
    ts.applyOptions({ fixLeftEdge: false, fixRightEdge: false });
    let min = 0, max = 0, perPx = 0;
    const s = series[0];
    if (s) {
      const h = chart.paneSize().height;
      const m = chart.priceScale('right').options().scaleMargins;
      const top = s.coordinateToPrice(h * m.top), bottom = s.coordinateToPrice(h * (1 - m.bottom));
      if (top != null && bottom != null) { max = top; min = bottom; perPx = (max - min) / (h * (1 - m.top - m.bottom)); }
    }
    start = { x: e.clientX, y: e.clientY, pos: ts.scrollPosition(), perBar: ts.width() / (view.to - view.from), perPx, min, max };
  };
  const stop = () => { start = null; active?.classList.remove('panning'); active = null; };
  const onMoveEv = (e: PointerEvent) => {
    if (!start) return;
    if (!(e.buttons & held)) { stop(); return; } // soltou fora da janela
    ts.scrollToPosition(start.pos - (e.clientX - start.x) / start.perBar, false);
    if (start.perPx) {
      const d = (e.clientY - start.y) * start.perPx;
      setRange({ min: start.min + d, max: start.max + d });
    }
    onMove?.();
  };
  // no Windows o menu abre ao soltar o botão, às vezes já fora do gráfico
  const onMenu = (e: Event) => { if (noMenu) { e.preventDefault(); noMenu = false; } };
  const onDbl = () => {
    setRange(null);
    ts.fitContent();
    onMove?.();
  };

  nodes.forEach((n) => { n.addEventListener('pointerdown', onDown, true); n.addEventListener('dblclick', onDbl); });
  window.addEventListener('pointermove', onMoveEv);
  window.addEventListener('pointerup', stop);
  window.addEventListener('blur', stop);
  window.addEventListener('contextmenu', onMenu, true);
  return () => {
    stop();
    nodes.forEach((n) => { n.removeEventListener('pointerdown', onDown, true); n.removeEventListener('dblclick', onDbl); });
    window.removeEventListener('pointermove', onMoveEv);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('blur', stop);
    window.removeEventListener('contextmenu', onMenu, true);
  };
}
