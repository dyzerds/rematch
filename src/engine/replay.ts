/**
 * Deterministic replay: a sim plus its seed, options and per-tick inputs
 * fully determines every later state. Replays prove it by comparing hashes.
 */

export interface ReplayLog<I> {
  game: string;
  /** Bumped when a sim change makes old logs invalid. */
  version: number;
  seed: number;
  options: unknown;
  /** One entry per tick (real-time games) or per command (turn-based games). */
  inputs: I[];
  /** Hash after the last input, as recorded. */
  finalHash?: string;
}

export interface Replayable<I> {
  step(input: I): void;
  hash(): string;
}

/** Feeds every input into `sim`; returns the final hash. onStep sees the hash after each input. */
export function runReplay<I>(sim: Replayable<I>, inputs: readonly I[], onStep?: (i: number, hash: string) => void): string {
  for (let i = 0; i < inputs.length; i++) {
    sim.step(inputs[i] as I);
    if (onStep) onStep(i, sim.hash());
  }
  return sim.hash();
}
