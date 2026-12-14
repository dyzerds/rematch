/**
 * Frame-time overlay: p50 / p95 / max of sim+render milliseconds over the
 * last 600 frames, against the 16.7 ms budget of a 60 Hz display.
 */

import type { FrameStats } from '#engine/loop.ts';

const BUDGET_MS = 1000 / 60;

export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] as number;
}

export class FrameStatsOverlay {
  private readonly el: HTMLElement;
  private last = 0;

  constructor(parent: HTMLElement, visible: boolean) {
    this.el = document.createElement('div');
    this.el.className = 'frame-stats';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.hidden = !visible;
    parent.append(this.el);
  }

  setVisible(visible: boolean): void {
    this.el.hidden = !visible;
  }

  update(stats: FrameStats): void {
    if (this.el.hidden) return;
    const now = performance.now();
    if (now - this.last < 250) return;
    this.last = now;
    const t = stats.totals();
    const p50 = percentile(t, 50);
    const p95 = percentile(t, 95);
    const max = t[t.length - 1] ?? 0;
    this.el.textContent = `frame ms  p50 ${p50.toFixed(2)}  p95 ${p95.toFixed(2)}  max ${max.toFixed(2)}  (budget ${BUDGET_MS.toFixed(1)})`;
    this.el.classList.toggle('over', p95 > BUDGET_MS);
  }
}
