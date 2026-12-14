/**
 * Legal move generation and move application (WCDF rules 1.15–1.21).
 */

import { bit, JUMP, KING_DIRS, KING_ROW, low, MAN_DIRS, opponent, own, RED, STEP, WHITE, type Position } from './board.ts';

export interface Move {
  readonly from: number;
  /** Squares landed on, in order. One square for an ordinary move. */
  readonly path: readonly number[];
  /** Mask of captured squares; 0 for an ordinary move. */
  readonly captures: number;
}

export const dest = (m: Move): number => m.path[m.path.length - 1]!;

/**
 * All legal moves for the side to move. If any capture exists, only captures
 * are returned (rule 1.20), each a complete jump sequence. Every distinct
 * sequence is its own move, even when two end on the same square.
 */
export function legalMoves(p: Position): Move[] {
  const mine = own(p);
  const theirs = opponent(p);
  const occupied = (p.red | p.white) >>> 0;
  const out: Move[] = [];
  const path: number[] = [];

  for (let b = mine; b !== 0; b &= b - 1) {
    const from = low(b);
    const king = (p.kings & bit(from)) !== 0;
    const dirs = king ? KING_DIRS : MAN_DIRS[p.turn];
    const kingRow = KING_ROW[p.turn];

    // Rule 1.20: a piece is jumped at most once; captured pieces stay on the
    // board until the sequence ends (rule 1.19). The mover's origin is vacant.
    const extend = (sq: number, captured: number, occ: number): boolean => {
      let any = false;
      for (const d of dirs) {
        const land = JUMP[d]![sq]!;
        if (land < 0) continue;
        const over = bit(STEP[d]![sq]!);
        if ((theirs & over) === 0 || (captured & over) !== 0 || (occ & bit(land)) !== 0) continue;
        any = true;
        path.push(land);
        const cap = (captured | over) >>> 0;
        // Rule 1.19: a man that reaches the king row by capturing is crowned and stops.
        const crowned = !king && (kingRow & bit(land)) !== 0;
        if (crowned || !extend(land, cap, occ)) out.push({ from, path: path.slice(), captures: cap });
        path.pop();
      }
      return any;
    };
    extend(from, 0, (occupied & ~bit(from)) >>> 0);
  }
  if (out.length > 0) return out;

  for (let b = mine; b !== 0; b &= b - 1) {
    const from = low(b);
    const dirs = (p.kings & bit(from)) !== 0 ? KING_DIRS : MAN_DIRS[p.turn];
    for (const d of dirs) {
      const to = STEP[d]![from]!;
      if (to >= 0 && (occupied & bit(to)) === 0) out.push({ from, path: [to], captures: 0 });
    }
  }
  return out;
}

/** The position after `m`, which must be legal in `p`. */
export function play(p: Position, m: Move): Position {
  const fromBit = bit(m.from);
  const toBit = bit(dest(m));
  const wasKing = (p.kings & fromBit) !== 0;
  const moved = (pieces: number): number => ((pieces & ~fromBit) | toBit) >>> 0;
  const taken = (pieces: number): number => (pieces & ~m.captures) >>> 0;

  let kings = (p.kings & ~fromBit & ~m.captures) >>> 0;
  // Rule 1.16: a man reaching the far row becomes a king (and the turn ends).
  if (wasKing || (KING_ROW[p.turn] & toBit) !== 0) kings = (kings | toBit) >>> 0;

  return p.turn === RED
    ? { red: moved(p.red), white: taken(p.white), kings, turn: WHITE }
    : { red: taken(p.red), white: moved(p.white), kings, turn: RED };
}

export const isCapture = (m: Move): boolean => m.captures !== 0;

/** True if the move is by a man (an advance, since men only move forward). */
export const isManMove = (p: Position, m: Move): boolean => (p.kings & bit(m.from)) === 0;

/** Standard notation with official numbers: "11-15", or "15x24x31" for jumps. */
export function notation(m: Move): string {
  const squares = [m.from, ...m.path].map((s) => s + 1);
  return squares.join(m.captures !== 0 ? 'x' : '-');
}

/** Counts leaf positions `depth` plies ahead; every jump sequence counts separately. */
export function perft(p: Position, depth: number): number {
  if (depth === 0) return 1;
  const moves = legalMoves(p);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += perft(play(p, m), depth - 1);
  return n;
}
