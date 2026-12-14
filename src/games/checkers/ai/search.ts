/**
 * The computer opponent: negamax alpha-beta with iterative deepening, a
 * transposition table, history move ordering and a capture extension.
 * Pure and synchronous, so tests run it directly; ai/worker.ts runs it off
 * the main thread in the browser.
 */

import type { Rng } from '#engine/random.ts';
import { bit, count, KING_DIRS, low, MAN_DIRS, RED, STEP, type Position } from '../sim/board.ts';
import { legalMoves, play, type Move } from '../sim/moves.ts';

export interface Limits {
  /** Deepest iteration, in plies. */
  readonly depth: number;
  /** Stop after this many nodes (deterministic, unlike time). */
  readonly nodes: number;
  /** Polled every 1024 nodes; true stops the search. */
  readonly timeUp?: () => boolean;
  /** Weak levels add up to ± this much (eval units) to each root move's score. */
  readonly noise: number;
}

export interface Thought {
  readonly move: Move;
  /** Score for the side to move, in eval units (a man is 100). */
  readonly score: number;
  /** Deepest completed iteration. */
  readonly depth: number;
  readonly nodes: number;
}

// ---- Evaluation, in hundredths of a man, from Red's side.

const MAN = 100;
const KING = 135;
/** Men are worth more as they advance; index = rows advanced (row 7 is the king row). */
const ADVANCE = [0, 1, 3, 6, 10, 15, 21, 0];
/** Back-rank guard: men on 1 and 3 (Red) or 30 and 32 (White) stop the opponent crowning there. */
const GUARD = 12;
const GUARD_SQ: readonly [number, number] = [bit(0) | bit(2), (bit(29) | bit(31)) >>> 0];
/** Squares 14, 15, 18 and 19. */
const CENTER = 6;
const CENTER_SQ = (bit(13) | bit(14) | bit(17) | bit(18)) >>> 0;
const MOBILITY = 3;

function mobility(p: Position, side: 0 | 1): number {
  const mine = side === RED ? p.red : p.white;
  const empty = ~(p.red | p.white);
  let n = 0;
  for (let b = mine; b !== 0; b &= b - 1) {
    const sq = low(b);
    for (const d of (p.kings & bit(sq)) !== 0 ? KING_DIRS : MAN_DIRS[side]) {
      const to = STEP[d]![sq]!;
      if (to >= 0 && (empty & bit(to)) !== 0) n++;
    }
  }
  return n;
}

/** Static score for the side to move. */
export function evaluate(p: Position): number {
  const redMen = (p.red & ~p.kings) >>> 0;
  const whiteMen = (p.white & ~p.kings) >>> 0;
  const redKings = count(p.red & p.kings);
  const whiteKings = count(p.white & p.kings);
  const redMat = MAN * count(redMen) + KING * redKings;
  const whiteMat = MAN * count(whiteMen) + KING * whiteKings;

  let s = redMat - whiteMat;
  for (let b = redMen; b !== 0; b &= b - 1) s += ADVANCE[low(b) >> 2]!;
  for (let b = whiteMen; b !== 0; b &= b - 1) s -= ADVANCE[7 - (low(b) >> 2)]!;
  if (whiteMen) s += GUARD * count(redMen & GUARD_SQ[0]);
  if (redMen) s -= GUARD * count(whiteMen & GUARD_SQ[1]);
  s += CENTER * (count(p.red & CENTER_SQ) - count(p.white & CENTER_SQ));
  s += MOBILITY * (mobility(p, 0) - mobility(p, 1));
  // When ahead, trade down: the same lead is worth more with fewer pieces left.
  const pieces = count(p.red) + count(p.white);
  s += ((redMat - whiteMat) * (24 - pieces)) >> 6;
  return p.turn === RED ? s : -s;
}

// ---- Search.

export const WIN = 30000;
const INF = 32000;
const MAX_PLY = 96;
const EXACT = 1;
const LOWER = 2;
const UPPER = 3;

/** murmur3's 32-bit finalizer. */
function mix(h: number): number {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}

/** Two independent 32-bit keys of a position; together a 64-bit key. */
function keys(p: Position): [number, number] {
  const a = mix(mix(mix(mix(0x9e3779b9 ^ p.red) ^ p.white) ^ p.kings) ^ p.turn);
  const b = mix(mix(mix(mix(0x7f4a7c15 ^ p.white) ^ p.kings) ^ p.red) ^ (p.turn + 7));
  return [a, b];
}

export class Searcher {
  private readonly mask: number;
  private readonly ttA: Int32Array;
  private readonly ttB: Int32Array;
  private readonly ttScore: Int16Array;
  private readonly ttDepth: Int8Array;
  private readonly ttFlag: Uint8Array;
  /** Index + 1 of the best move in legalMoves order; 0 if none. */
  private readonly ttMove: Uint8Array;
  /** History heuristic, by from * 32 + destination. */
  private readonly hist = new Int32Array(32 * 32);
  /** Keys of the game positions since the last irreversible move, then the search path. */
  private pathA: number[] = [];
  private pathB: number[] = [];
  /** Index in the path where repetitions can start (after the last capture or man move). */
  private reversibleFrom: number[] = [];
  private nodes = 0;
  private limits: Limits = { depth: 1, nodes: Infinity, noise: 0 };
  private stopped = false;

  constructor(ttBits = 20) {
    const size = 1 << ttBits;
    this.mask = size - 1;
    this.ttA = new Int32Array(size);
    this.ttB = new Int32Array(size);
    this.ttScore = new Int16Array(size);
    this.ttDepth = new Int8Array(size);
    this.ttFlag = new Uint8Array(size);
    this.ttMove = new Uint8Array(size);
  }

  /** Forgets everything learned; call at the start of a game. */
  clear(): void {
    this.ttFlag.fill(0);
    this.hist.fill(0);
  }

  /**
   * Picks a move for the side to move in `p`, which must have one.
   * `history` holds the game's positions before `p` since the last capture
   * or man move (oldest first), so the search sees repetitions.
   */
  think(p: Position, history: readonly Position[], limits: Limits, rng: Rng): Thought {
    const moves = legalMoves(p);
    if (moves.length === 0) throw new Error('No legal move');
    this.limits = limits;
    this.nodes = 0;
    this.stopped = false;
    this.pathA = [];
    this.pathB = [];
    for (const h of history) {
      const [a, b] = keys(h);
      this.pathA.push(a);
      this.pathB.push(b);
    }
    const [ra, rb] = keys(p);
    this.pathA.push(ra);
    this.pathB.push(rb);
    this.reversibleFrom = [0];
    for (let i = this.hist.length - 1; i >= 0; i--) this.hist[i]! >>= 2;

    if (moves.length === 1 && limits.noise === 0) return { move: moves[0]!, score: 0, depth: 0, nodes: 0 };

    let best = moves[0]!;
    let bestScore = 0;
    let done = 0;
    let order = moves.map((_, i) => i);
    for (let depth = 1; depth <= limits.depth; depth++) {
      const scores = new Array<number>(moves.length).fill(-INF);
      let alpha = -INF;
      for (const i of order) {
        const child = play(p, moves[i]!);
        // Noisy levels need every root score exact, so they search with a full window.
        const a = limits.noise > 0 ? -INF : alpha;
        scores[i] = -this.negamax(child, depth - 1, 1, -INF, -a, this.irreversible(p, moves[i]!));
        if (this.stopped && depth > 1) break;
        if (scores[i]! > alpha) alpha = scores[i]!;
      }
      if (this.stopped && depth > 1) break;
      done = depth;
      order = order.slice().sort((x, y) => scores[y]! - scores[x]!);
      let pick = order[0]!;
      if (limits.noise > 0) {
        let top = -Infinity;
        for (const i of order) {
          const s = scores[i]! + rng.range(-limits.noise, limits.noise);
          if (s > top) [top, pick] = [s, i];
        }
      }
      best = moves[pick]!;
      bestScore = scores[order[0]!]!;
      if (Math.abs(bestScore) >= WIN - MAX_PLY || this.stopped) break;
    }
    return { move: best, score: bestScore, depth: done, nodes: this.nodes };
  }

  private irreversible(p: Position, m: Move): boolean {
    return m.captures !== 0 || (p.kings & bit(m.from)) === 0;
  }

  private negamax(p: Position, depth: number, ply: number, alpha: number, beta: number, reset: boolean): number {
    this.nodes++;
    if (this.nodes >= this.limits.nodes || ((this.nodes & 1023) === 0 && this.limits.timeUp?.())) this.stopped = true;
    if (this.stopped) return 0;

    const [ka, kb] = keys(p);
    // Repetition: a position already on the path (same side to move) is scored a draw.
    const n = this.pathA.length;
    const from = reset ? n : this.reversibleFrom[this.reversibleFrom.length - 1]!;
    for (let i = n - 2; i >= from; i -= 2) if (this.pathA[i] === ka && this.pathB[i] === kb) return 0;

    const moves = legalMoves(p);
    if (moves.length === 0) return -(WIN - ply);
    const capture = moves[0]!.captures !== 0;
    // Capture extension: captures are forced, so a position with one pending is never scored statically.
    if ((depth <= 0 && !capture) || ply >= MAX_PLY) return evaluate(p);

    const slot = ka & this.mask;
    let ttBest = -1;
    if (this.ttFlag[slot] !== 0 && this.ttA[slot] === ka && this.ttB[slot] === kb) {
      ttBest = this.ttMove[slot]! - 1;
      if (this.ttDepth[slot]! >= depth) {
        let s = this.ttScore[slot]!;
        if (s > WIN - MAX_PLY) s -= ply;
        else if (s < -(WIN - MAX_PLY)) s += ply;
        const f = this.ttFlag[slot];
        if (f === EXACT || (f === LOWER && s >= beta) || (f === UPPER && s <= alpha)) return s;
      }
    }

    const order = moves.map((_, i) => i);
    const rank = (i: number): number => {
      const m = moves[i]!;
      return i === ttBest ? 1 << 30 : this.hist[m.from * 32 + m.path[m.path.length - 1]!]!;
    };
    order.sort((x, y) => rank(y) - rank(x));

    this.pathA.push(ka);
    this.pathB.push(kb);
    if (reset) this.reversibleFrom.push(n);
    const alpha0 = alpha;
    let best = -INF;
    let bestIndex = order[0]!;
    for (const i of order) {
      const m = moves[i]!;
      const s = -this.negamax(play(p, m), depth - 1, ply + 1, -beta, -alpha, this.irreversible(p, m));
      if (this.stopped) break;
      if (s > best) {
        best = s;
        bestIndex = i;
      }
      if (s > alpha) alpha = s;
      if (alpha >= beta) {
        if (!capture) this.hist[m.from * 32 + m.path[m.path.length - 1]!]! += depth * depth;
        break;
      }
    }
    this.pathA.pop();
    this.pathB.pop();
    if (reset) this.reversibleFrom.pop();
    if (this.stopped) return 0;

    this.ttA[slot] = ka;
    this.ttB[slot] = kb;
    this.ttDepth[slot] = Math.max(-128, Math.min(127, depth));
    this.ttScore[slot] = best > WIN - MAX_PLY ? best + ply : best < -(WIN - MAX_PLY) ? best - ply : best;
    this.ttFlag[slot] = best <= alpha0 ? UPPER : best >= beta ? LOWER : EXACT;
    this.ttMove[slot] = Math.min(255, bestIndex + 1);
    return best;
  }
}
