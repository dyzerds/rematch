/**
 * Menu navigation for keyboard and gamepad on every DOM screen: arrow keys or
 * d-pad/left stick move focus spatially, gamepad A clicks, B goes back.
 * Disabled while a game runs (the game owns the pad then).
 */

import type { Gamepads } from '#engine/input/gamepad.ts';
import { focusables } from './dom.ts';

type Dir = 'up' | 'down' | 'left' | 'right';

const PAD_DIRS: [number, Dir][] = [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']];
const KEY_DIRS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const REPEAT_DELAY = 400;
const REPEAT_EVERY = 120;
const STICK = 0.6;

function center(r: DOMRect): [number, number] {
  return [r.left + r.width / 2, r.top + r.height / 2];
}

/** Picks the nearest focusable in direction `dir`, weighting off-axis distance double. */
export function spatialNext(from: HTMLElement | null, candidates: HTMLElement[], dir: Dir): HTMLElement | null {
  if (!from || !candidates.includes(from)) return candidates[0] ?? null;
  const [fx, fy] = center(from.getBoundingClientRect());
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const c of candidates) {
    if (c === from) continue;
    const [cx, cy] = center(c.getBoundingClientRect());
    const dx = cx - fx;
    const dy = cy - fy;
    const along = dir === 'up' ? -dy : dir === 'down' ? dy : dir === 'left' ? -dx : dx;
    const across = dir === 'up' || dir === 'down' ? Math.abs(dx) : Math.abs(dy);
    if (along <= 1) continue;
    const score = along + 2 * across;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

/** Arrow keys keep their native meaning inside these controls. */
function ownsArrows(el: Element | null, dir: Dir): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    if (el.type === 'range') return dir === 'left' || dir === 'right';
    return el.type !== 'checkbox' && el.type !== 'radio';
  }
  return false;
}

export class Nav {
  enabled = true;
  /** Region whose focusables are navigable (a screen, or the pause dialog). */
  scope: HTMLElement = document.body;
  /** Gamepad B. Esc is handled by each screen's own key listener. */
  onBack: (() => void) | null = null;
  private readonly gamepads: Gamepads;
  private held = new Map<string, number>(); // control -> next repeat time
  private down = new Set<string>(); // buttons held last frame, for edges
  private frame = 0;

  constructor(gamepads: Gamepads) {
    this.gamepads = gamepads;
  }

  start(): void {
    window.addEventListener('keydown', this.onKey);
    const tick = (t: number): void => {
      this.frame = requestAnimationFrame(tick);
      this.pollPads(t);
    };
    this.frame = requestAnimationFrame(tick);
  }

  stop(): void {
    window.removeEventListener('keydown', this.onKey);
    cancelAnimationFrame(this.frame);
  }

  move(dir: Dir): void {
    const active = document.activeElement as HTMLElement | null;
    const list = focusables(this.scope);
    const next = spatialNext(active && this.scope.contains(active) ? active : null, list, dir);
    next?.focus();
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    const dir = KEY_DIRS[e.key];
    if (!this.enabled || !dir || e.altKey || e.ctrlKey || e.metaKey) return;
    if (ownsArrows(document.activeElement, dir)) return;
    e.preventDefault();
    this.move(dir);
  };

  /** True only on the frame a button goes down. */
  private edge(id: string, isDown: boolean): boolean {
    const was = this.down.has(id);
    if (isDown) this.down.add(id);
    else this.down.delete(id);
    return isDown && !was;
  }

  /** True on the first frame a control is held and then at the repeat rate. */
  private repeat(id: string, down: boolean, t: number): boolean {
    if (!down) {
      this.held.delete(id);
      return false;
    }
    const due = this.held.get(id);
    if (due === undefined) {
      this.held.set(id, t + REPEAT_DELAY);
      return true;
    }
    if (t >= due) {
      this.held.set(id, t + REPEAT_EVERY);
      return true;
    }
    return false;
  }

  private pollPads(t: number): void {
    if (!this.enabled) {
      this.held.clear();
      this.down = new Set(['a', 'b']); // a button still held when nav re-enables must not click
      return;
    }
    this.gamepads.poll();
    const pads = this.gamepads.pads;
    if (pads.length === 0) return;
    const btn = (i: number): boolean => pads.some((p) => (p.buttons[i] ?? 0) > 0.5);
    const axis = (i: number, sign: number): boolean => pads.some((p) => (p.axes[i] ?? 0) * sign > STICK);
    const stick: Record<Dir, boolean> = { up: axis(1, -1), down: axis(1, 1), left: axis(0, -1), right: axis(0, 1) };

    for (const [button, dir] of PAD_DIRS) {
      if (!this.repeat(dir, btn(button) || stick[dir], t)) continue;
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && active.type === 'range' && (dir === 'left' || dir === 'right')) {
        if (dir === 'left') active.stepDown();
        else active.stepUp();
        active.dispatchEvent(new Event('input', { bubbles: true }));
        active.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        this.move(dir);
      }
    }
    if (this.edge('a', btn(0))) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && this.scope.contains(active)) active.click();
      else this.move('down');
    }
    if (this.edge('b', btn(1))) this.onBack?.();
  }
}
