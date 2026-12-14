/**
 * A canvas that fills its parent and stays sharp on high-DPI screens.
 * Drawing code works in CSS pixels; the backing store is scaled by DPR.
 */

export interface FitCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** Size in CSS pixels. */
  width: number;
  height: number;
  dpr: number;
  /** Resets the transform to CSS-pixel units; call at the start of each frame. */
  begin(): void;
  dispose(): void;
}

export function createCanvas(parent: HTMLElement, label: string): FitCanvas {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  parent.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');

  const fit: FitCanvas = {
    canvas,
    ctx,
    width: 1,
    height: 1,
    dpr: 1,
    begin() {
      ctx.setTransform(fit.dpr, 0, 0, fit.dpr, 0, 0);
    },
    dispose() {
      observer.disconnect();
      canvas.remove();
    },
  };

  const resize = (): void => {
    const r = parent.getBoundingClientRect();
    fit.dpr = Math.min(window.devicePixelRatio || 1, 3);
    fit.width = Math.max(1, Math.round(r.width));
    fit.height = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(fit.width * fit.dpr);
    canvas.height = Math.round(fit.height * fit.dpr);
    canvas.style.width = `${fit.width}px`;
    canvas.style.height = `${fit.height}px`;
  };
  const observer = new ResizeObserver(resize);
  observer.observe(parent);
  resize();
  return fit;
}
