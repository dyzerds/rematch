/** Services shared by every screen and the game shell. Created once in main.ts. */

import type { Audio } from '#engine/audio.ts';
import type { Gamepads } from '#engine/input/gamepad.ts';
import type { Keyboard } from '#engine/input/keyboard.ts';
import type { SettingsStore } from '#engine/settings.ts';
import type { Nav } from './nav.ts';

export interface AppContext {
  settings: SettingsStore;
  audio: Audio;
  keyboard: Keyboard;
  gamepads: Gamepads;
  nav: Nav;
  /** Navigates to a hash route, e.g. "#/play/checkers". */
  go(hash: string): void;
}

/** A screen mounts into `root` and returns its cleanup. */
export type Screen<A = undefined> = (root: HTMLElement, ctx: AppContext, arg: A) => () => void;
