/**
 * Gamepad API polling. Browsers expose pads only as snapshots, so state is
 * read once per tick via poll(). Indices follow the W3C "standard" mapping
 * (https://w3c.github.io/gamepad/#remapping).
 */

import { ANY_PAD, type Source } from './actions.ts';

export const DEADZONE = 0.25;

export interface PadSnapshot {
  index: number;
  id: string;
  standard: boolean;
  buttons: number[];
  axes: number[];
}

export type GetGamepads = () => ArrayLike<Gamepad | null>;

const defaultGetGamepads: GetGamepads = () =>
  typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];

export class Gamepads {
  pads: PadSnapshot[] = [];
  private readonly getGamepads: GetGamepads;

  constructor(getGamepads: GetGamepads = defaultGetGamepads) {
    this.getGamepads = getGamepads;
  }

  poll(): void {
    const out: PadSnapshot[] = [];
    const list = this.getGamepads();
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      if (!g || !g.connected) continue;
      out.push({
        index: g.index,
        id: g.id,
        standard: g.mapping === 'standard',
        buttons: Array.from(g.buttons, (b) => b.value || (b.pressed ? 1 : 0)),
        axes: Array.from(g.axes),
      });
    }
    this.pads = out;
  }

  /** Value in [0, 1] of one source on pad `index` (ANY_PAD = strongest of all pads). */
  value(index: number, src: Source): number {
    if ('key' in src) return 0;
    let best = 0;
    for (const p of this.pads) {
      if (index !== ANY_PAD && p.index !== index) continue;
      let v: number;
      if ('button' in src) {
        v = p.buttons[src.button] ?? 0;
      } else {
        const raw = (p.axes[src.axis] ?? 0) * src.dir;
        v = raw > DEADZONE ? (raw - DEADZONE) / (1 - DEADZONE) : 0;
      }
      if (v > best) best = v;
    }
    return best;
  }

  /** The first button pressed or axis pushed past `threshold`, for rebinding. */
  firstActive(threshold = 0.6): { pad: number; source: Source } | null {
    for (const p of this.pads) {
      for (let b = 0; b < p.buttons.length; b++) {
        if ((p.buttons[b] ?? 0) > threshold) return { pad: p.index, source: { button: b } };
      }
      for (let a = 0; a < p.axes.length; a++) {
        const v = p.axes[a] ?? 0;
        if (Math.abs(v) > threshold) return { pad: p.index, source: { axis: a, dir: v > 0 ? 1 : -1 } };
      }
    }
    return null;
  }
}

/** Standard-mapping names, for labels. */
export const PAD_BUTTON_NAMES: readonly string[] = [
  'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L3', 'R3',
  'D-pad Up', 'D-pad Down', 'D-pad Left', 'D-pad Right', 'Home',
];

export const PAD_AXIS_NAMES: readonly string[] = ['Left stick X', 'Left stick Y', 'Right stick X', 'Right stick Y'];
