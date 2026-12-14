/**
 * One game from start to result: move history, undo, and the end-of-game
 * rules (WCDF rules 1.29–1.32).
 *
 * The rules make draws something a player claims and a referee confirms. Here
 * they are declared automatically at the moment a claim would first succeed;
 * see ../README.md, "Rule mapping".
 */

import { Hasher } from '#engine/hash.ts';
import { RED, samePosition, START, WHITE, type Position, type Side } from './board.ts';
import { isCapture, isManMove, legalMoves, play, type Move } from './moves.ts';

export type Result =
  | { readonly kind: 'win'; readonly winner: Side; readonly reason: 'no-moves' | 'resignation' }
  | { readonly kind: 'draw'; readonly reason: 'repetition' | 'forty-moves' | 'agreement' };

/** Rule 1.32.2: 40 moves by each player, so 80 plies, with no man move and no capture. */
export const QUIET_PLY_LIMIT = 80;

interface Ply {
  readonly position: Position;
  /** Plies played since the last man move or capture. */
  readonly quiet: number;
}

export class Match {
  private readonly plies: Ply[];
  private readonly played: Move[] = [];
  private moves: Move[];
  result: Result | null = null;

  constructor(start: Position = START) {
    this.plies = [{ position: start, quiet: 0 }];
    this.moves = legalMoves(start);
    this.settle();
  }

  get position(): Position {
    return this.plies[this.plies.length - 1]!.position;
  }
  get legal(): readonly Move[] {
    return this.result ? [] : this.moves;
  }
  get history(): readonly Move[] {
    return this.played;
  }
  get quietPlies(): number {
    return this.plies[this.plies.length - 1]!.quiet;
  }
  /** Positions in order, the start first. */
  get positions(): Position[] {
    return this.plies.map((p) => p.position);
  }

  /** Plays a legal move: one from `legal`, or an equal one (same start and path). */
  play(move: Move): void {
    if (this.result) throw new Error('The game is over');
    const m = this.moves.find((x) => x.from === move.from && x.path.join() === move.path.join());
    if (!m) throw new Error('Illegal move');
    const before = this.position;
    const quiet = isCapture(m) || isManMove(before, m) ? 0 : this.quietPlies + 1;
    this.plies.push({ position: play(before, m), quiet });
    this.played.push(m);
    this.moves = legalMoves(this.position);
    this.settle();
  }

  /** Takes back the last move; returns false at the start. */
  undo(): boolean {
    if (this.played.length === 0) return false;
    this.plies.pop();
    this.played.pop();
    this.moves = legalMoves(this.position);
    this.result = null;
    this.settle();
    return true;
  }

  resign(side: Side): void {
    if (!this.result) this.result = { kind: 'win', winner: side === RED ? WHITE : RED, reason: 'resignation' };
  }

  agreeDraw(): void {
    if (!this.result) this.result = { kind: 'draw', reason: 'agreement' };
  }

  /** How many times the current position has occurred, this one included. */
  occurrences(): number {
    const now = this.position;
    let n = 0;
    // Positions before the last man move or capture can never recur.
    for (let i = this.plies.length - 1, back = this.quietPlies; i >= 0 && back >= 0; i--, back--) {
      if (samePosition(this.plies[i]!.position, now)) n++;
    }
    return n;
  }

  private settle(): void {
    // Rule 1.30: the player with no move on their turn has lost. Checked
    // first: a move that leaves the opponent without moves wins outright.
    if (this.moves.length === 0) {
      this.result = { kind: 'win', winner: this.position.turn === RED ? WHITE : RED, reason: 'no-moves' };
    } else if (this.occurrences() >= 3) {
      this.result = { kind: 'draw', reason: 'repetition' }; // rule 1.32.1
    } else if (this.quietPlies >= QUIET_PLY_LIMIT) {
      this.result = { kind: 'draw', reason: 'forty-moves' }; // rule 1.32.2
    }
  }

  hash(): string {
    const h = new Hasher();
    for (const { position: p } of this.plies) h.u32(p.red).u32(p.white).u32(p.kings).u32(p.turn);
    return h.u32(this.result ? 1 : 0).digest();
  }
}
