/**
 * Web Worker entry: searches off the main thread so the page never stalls.
 * Keeps one Searcher, so its transposition table carries over between moves.
 */

import { Rng } from '#engine/random.ts';
import { LEVELS } from '../config.ts';
import type { Position } from '../sim/board.ts';
import { Searcher } from './search.ts';

export interface Request {
  readonly id: number;
  readonly position: Position;
  /** Earlier positions since the last capture or man move, oldest first. */
  readonly history: readonly Position[];
  readonly level: number;
  readonly seed: number;
  /** First move of a game: forget the previous game. */
  readonly fresh: boolean;
}

export interface Reply {
  readonly id: number;
  readonly from: number;
  readonly path: readonly number[];
  readonly ms: number;
  readonly depth: number;
  readonly nodes: number;
}

const searcher = new Searcher();

self.onmessage = (e: MessageEvent<Request>): void => {
  const { id, position, history, level, seed, fresh } = e.data;
  if (fresh) searcher.clear();
  const l = LEVELS[level]!;
  const t0 = performance.now();
  const timeUp = l.ms > 0 ? (): boolean => performance.now() - t0 >= l.ms : undefined;
  const t = searcher.think(position, history, { ...l, timeUp }, new Rng(seed));
  const reply: Reply = { id, from: t.move.from, path: t.move.path, ms: performance.now() - t0, depth: t.depth, nodes: t.nodes };
  self.postMessage(reply);
};
