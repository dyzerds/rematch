/**
 * Input vocabulary shared by every game. A game declares its actions and
 * default layouts; players can rebind any of them in Controls.
 */

/** One physical input. */
export type Source =
  | { key: string } // KeyboardEvent.code, e.g. "KeyW", "ArrowLeft", "Space"
  | { button: number } // Gamepad "standard" mapping button index
  | { axis: number; dir: 1 | -1 }; // one half of a Gamepad axis

export interface ActionDef {
  id: string;
  label: string;
  /** 'button' (default): pressed or not. 'axis': analog value in [-1, 1]. */
  kind?: 'button' | 'axis';
}

/** Button actions bind a list of sources; axis actions bind a negative and a positive list. */
export interface AxisBinding {
  neg: Source[];
  pos: Source[];
}
export type Binding = Source[] | AxisBinding;
export type Layout = Record<string, Binding>;

export interface InputSpec {
  actions: readonly ActionDef[];
  /**
   * Default keyboard layouts. [0] serves player 1 (or the solo player);
   * [1] lets a second player share the keyboard.
   */
  keyboard: readonly Layout[];
  /** Default layout for every gamepad. */
  gamepad: Layout;
}

/** Saved rebinds for one game; missing entries fall back to the defaults. */
export interface LayoutOverrides {
  keyboard?: (Layout | null)[];
  gamepad?: Layout;
}

/** Which devices feed one input slot (one local player). */
export type Device = { kind: 'keyboard'; layout: number } | { kind: 'gamepad'; index: number };

/** Gamepad index meaning "any connected pad". */
export const ANY_PAD = -1;

/** Esc and gamepad Start always open the pause menu and cannot be rebound. */
export const RESERVED_KEYS: ReadonlySet<string> = new Set(['Escape']);
export const PAUSE_BUTTON = 9;

export function isAxisBinding(b: Binding): b is AxisBinding {
  return !Array.isArray(b);
}

export function sourceId(s: Source): string {
  if ('key' in s) return `k:${s.key}`;
  if ('button' in s) return `b:${s.button}`;
  return `a:${s.axis}${s.dir > 0 ? '+' : '-'}`;
}

export function sameSource(a: Source, b: Source): boolean {
  return sourceId(a) === sourceId(b);
}
