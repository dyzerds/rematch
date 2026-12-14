/** Layout merging, labels and conflict detection for the Controls screen. */

import {
  isAxisBinding,
  sourceId,
  type Binding,
  type InputSpec,
  type Layout,
  type LayoutOverrides,
  type Source,
} from './actions.ts';
import { PAD_AXIS_NAMES, PAD_BUTTON_NAMES } from './gamepad.ts';

export interface ResolvedLayouts {
  keyboard: Layout[];
  gamepad: Layout;
}

function mergeLayout(spec: InputSpec, base: Layout | undefined, over: Layout | null | undefined): Layout {
  const out: Layout = {};
  for (const a of spec.actions) {
    const chosen = over?.[a.id] ?? base?.[a.id];
    out[a.id] = chosen ?? (a.kind === 'axis' ? { neg: [], pos: [] } : []);
  }
  return out;
}

/** Defaults with saved rebinds applied action by action; unknown ids are dropped. */
export function resolveLayouts(spec: InputSpec, overrides: LayoutOverrides | undefined): ResolvedLayouts {
  return {
    keyboard: spec.keyboard.map((base, i) => mergeLayout(spec, base, overrides?.keyboard?.[i])),
    gamepad: mergeLayout(spec, spec.gamepad, overrides?.gamepad),
  };
}

const KEY_NAMES: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Space: 'Space', Enter: 'Enter', Escape: 'Esc', Backspace: 'Backspace', Tab: 'Tab',
  ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl',
  AltLeft: 'Left Alt', AltRight: 'Right Alt', Slash: '/', Period: '.', Comma: ',', Semicolon: ';',
  Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Backslash: '\\',
};

export function sourceLabel(s: Source): string {
  if ('key' in s) {
    if (KEY_NAMES[s.key]) return KEY_NAMES[s.key] as string;
    if (/^Key[A-Z]$/.test(s.key)) return s.key.slice(3);
    if (/^Digit\d$/.test(s.key)) return s.key.slice(5);
    if (/^Numpad/.test(s.key)) return `Num ${s.key.slice(6)}`;
    return s.key;
  }
  if ('button' in s) return PAD_BUTTON_NAMES[s.button] ?? `Button ${s.button}`;
  const name = PAD_AXIS_NAMES[s.axis] ?? `Axis ${s.axis}`;
  const vertical = s.axis % 2 === 1;
  const arrow = vertical ? (s.dir > 0 ? '↓' : '↑') : s.dir > 0 ? '→' : '←';
  return `${name.replace(/ [XY]$/, '')} ${arrow}`;
}

function sourcesOf(b: Binding): Source[] {
  return isAxisBinding(b) ? [...b.neg, ...b.pos] : b;
}

/** Source id -> action ids, for every source bound to more than one action in a layout. */
export function findConflicts(layout: Layout): Map<string, string[]> {
  const uses = new Map<string, string[]>();
  for (const [action, binding] of Object.entries(layout)) {
    for (const s of sourcesOf(binding)) {
      const id = sourceId(s);
      uses.set(id, [...(uses.get(id) ?? []), action]);
    }
  }
  for (const [id, actions] of uses) if (new Set(actions).size < 2) uses.delete(id);
  return uses;
}

/** Every keyboard code bound in these layouts (the keys a game should capture). */
export function boundKeys(layouts: readonly Layout[]): Set<string> {
  const keys = new Set<string>();
  for (const layout of layouts) {
    for (const b of Object.values(layout)) for (const s of sourcesOf(b)) if ('key' in s) keys.add(s.key);
  }
  return keys;
}
