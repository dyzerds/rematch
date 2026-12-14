/**
 * Board geometry and positions for American checkers, after the WCDF Rules of
 * Draughts, section 1 (see ../README.md for the source and rule mapping).
 *
 * The 32 playable squares carry the official numbers 1–32 (rule 1.5). Square n
 * is bit n-1 of a 32-bit mask. Row 0 holds squares 1–4, Red's back rank
 * (rule 1.11), so Red men move toward higher numbers and White men toward lower.
 *
 *   row 0:  .  1  .  2  .  3  .  4        Red starts on 1–12
 *   row 1:  5  .  6  .  7  .  8  .
 *   ...
 *   row 7: 29  . 30  . 31  . 32  .        White starts on 21–32
 */

export const RED = 0;
export const WHITE = 1;
export type Side = typeof RED | typeof WHITE;

export interface Position {
  /** Masks of occupied squares (bit n-1 = square n), always unsigned. */
  readonly red: number;
  readonly white: number;
  /** Which of those pieces are kings. */
  readonly kings: number;
  readonly turn: Side;
}

/** Squares a man must reach to be crowned (rule 1.16): the far row from its side. */
export const KING_ROW: readonly [number, number] = [0xf0000000, 0x0000000f];

export const bit = (sq: number): number => (1 << sq) >>> 0;
/** Index of the lowest set bit. */
export const low = (mask: number): number => 31 - Math.clz32(mask & -mask);
export const count = (mask: number): number => {
  let n = 0;
  for (let m = mask; m !== 0; m &= m - 1) n++;
  return n;
};

export const rowOf = (sq: number): number => sq >> 2;
export const colOf = (sq: number): number => 2 * (sq & 3) + ((sq >> 2) % 2 === 0 ? 1 : 0);

/** Square index at (row, col), or -1 for a light square or off the board. */
export function squareAt(row: number, col: number): number {
  if (row < 0 || row > 7 || col < 0 || col > 7 || (row + col) % 2 === 0) return -1;
  return row * 4 + (col >> 1);
}

/** Diagonal directions as [row, col] deltas: up-left, up-right, down-left, down-right. */
const DIRS: readonly (readonly [number, number])[] = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

function table(steps: number): Int8Array[] {
  return DIRS.map(([dr, dc]) => {
    const t = new Int8Array(32);
    for (let sq = 0; sq < 32; sq++) t[sq] = squareAt(rowOf(sq) + dr * steps, colOf(sq) + dc * steps);
    return t;
  });
}

/** STEP[d][sq]: the neighbor of sq in direction d, or -1. */
export const STEP = table(1);
/** JUMP[d][sq]: the square two steps from sq in direction d, or -1. */
export const JUMP = table(2);

/** Directions each piece may move (rules 1.15, 1.17): men forward only, kings both ways. */
export const MAN_DIRS: readonly [readonly number[], readonly number[]] = [[2, 3], [0, 1]];
export const KING_DIRS: readonly number[] = [0, 1, 2, 3];

/** Rule 1.11: Red on 1–12, White on 21–32; rule 1.13: Red moves first. */
export const START: Position = { red: 0x00000fff, white: 0xfff00000, kings: 0, turn: RED };

/** Builds a position from official square numbers (1–32), for tests and set-ups. */
export function setup(p: { red?: number[]; white?: number[]; kings?: number[]; turn?: Side }): Position {
  const mask = (squares: number[] = []): number => squares.reduce((m, n) => (m | bit(n - 1)) >>> 0, 0);
  return { red: mask(p.red), white: mask(p.white), kings: mask(p.kings), turn: p.turn ?? RED };
}

export function samePosition(a: Position, b: Position): boolean {
  return a.red === b.red && a.white === b.white && a.kings === b.kings && a.turn === b.turn;
}

export const own = (p: Position): number => (p.turn === RED ? p.red : p.white);
export const opponent = (p: Position): number => (p.turn === RED ? p.white : p.red);
