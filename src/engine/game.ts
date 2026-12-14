/**
 * The contract between the site shell and a game. Every game folder exports
 * one GameModule from its index.ts; the shell does the rest (loop, pause,
 * quit, restart), so these paths behave the same in all seven games.
 */

import type { Audio } from './audio.ts';
import type { InputSpec } from './input/actions.ts';
import type { Input } from './input/input.ts';
import type { SettingsStore } from './settings.ts';

export interface Host {
  /** Element the game owns. It fills the viewport. */
  readonly root: HTMLElement;
  readonly input: Input;
  readonly settings: SettingsStore;
  readonly audio: Audio;
  /** URL query parameters (e.g. ?bench, ?seed=), for test and benchmark scenes. */
  readonly params: URLSearchParams;
  /** Effective reduced-motion flag: no shake, flashes or camera punches. */
  readonly reducedMotion: boolean;
  /** Shows a short centered message, e.g. "Player 2's turn". */
  banner(text: string, ms?: number): void;
  /** Opens the pause menu (for on-screen buttons). */
  pause(): void;
  /** Ends the game and returns to the main menu. */
  quit(): void;
}

export interface Game {
  /** One fixed simulation tick. Read input via host.input after the shell samples it. */
  step(): void;
  /** Draw; alpha in [0, 1) is how far the next tick has progressed. */
  render(alpha: number): void;
  /** Hash of the full simulation state, for replay and determinism checks. */
  stateHash(): string;
  dispose(): void;
  /** Called when the pause menu opens (true) or closes (false). */
  onPause?(paused: boolean): void;
}

export interface GameModule {
  id: string;
  input: InputSpec;
  /** Real-time games pause automatically when the tab is hidden. */
  realtime: boolean;
  /** Simulation ticks per second. Default 60. */
  hz?: number;
  create(host: Host): Game;
}
