/**
 * Draws the board on a canvas, flat geometric style. Pure drawing: the
 * controller (game.ts) decides what is selected, highlighted or animating.
 */

import type { FitCanvas } from '#engine/canvas.ts';
import { COLORS } from '../config.ts';
import { bit, colOf, rowOf, squareAt, type Position } from '../sim/board.ts';
import type { Move } from '../sim/moves.ts';

export interface Scene {
  /** Position to draw. While animating, the position before the move. */
  readonly position: Position;
  /** Show Red at the bottom (board turned 180°). */
  readonly flip: boolean;
  /** Display cell under the keyboard cursor (row * 8 + col), or null when hidden. */
  readonly cursor: number | null;
  readonly selected: number;
  /** Masks: pieces that can move, and squares the selected piece can land on next. */
  readonly movable: number;
  readonly targets: number;
  /** Squares already entered in a multiple jump. */
  readonly entered: readonly number[];
  readonly lastMove: Move | null;
  /** Move being animated and its progress in hops (0 to path length). */
  readonly anim: { readonly move: Move; readonly t: number } | null;
  readonly numbers: boolean;
}

export interface Layout {
  readonly x: number;
  readonly y: number;
  readonly cell: number;
}

export function layoutOf(fc: FitCanvas): Layout {
  const size = Math.max(8, Math.min(fc.width, fc.height) - 8);
  const cell = Math.floor(size / 8);
  return { x: Math.floor((fc.width - cell * 8) / 2), y: Math.floor((fc.height - cell * 8) / 2), cell };
}

/** Display [row, col] of a square. */
export function displayOf(sq: number, flip: boolean): [number, number] {
  const r = rowOf(sq);
  const c = colOf(sq);
  return flip ? [7 - r, 7 - c] : [r, c];
}

/** Square at a display cell, or -1 for a light square. */
export function squareOfCell(row: number, col: number, flip: boolean): number {
  return flip ? squareAt(7 - row, 7 - col) : squareAt(row, col);
}

/** Display cell (row * 8 + col) under a point in CSS pixels, or -1. */
export function cellAt(l: Layout, x: number, y: number): number {
  const col = Math.floor((x - l.x) / l.cell);
  const row = Math.floor((y - l.y) / l.cell);
  return row < 0 || row > 7 || col < 0 || col > 7 ? -1 : row * 8 + col;
}

export function draw(fc: FitCanvas, s: Scene): void {
  const { ctx } = fc;
  const l = layoutOf(fc);
  const { cell } = l;
  fc.begin();
  ctx.clearRect(0, 0, fc.width, fc.height);

  const center = (sq: number): [number, number] => {
    const [r, c] = displayOf(sq, s.flip);
    return [l.x + (c + 0.5) * cell, l.y + (r + 0.5) * cell];
  };

  // Frame and squares.
  ctx.fillStyle = COLORS.frame;
  ctx.fillRect(l.x - 4, l.y - 4, cell * 8 + 8, cell * 8 + 8);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? COLORS.light : COLORS.dark;
      ctx.fillRect(l.x + c * cell, l.y + r * cell, cell, cell);
    }
  }

  const tint = (sq: number, color: string): void => {
    const [r, c] = displayOf(sq, s.flip);
    ctx.fillStyle = color;
    ctx.fillRect(l.x + c * cell, l.y + r * cell, cell, cell);
  };
  if (s.lastMove && !s.anim) for (const sq of [s.lastMove.from, ...s.lastMove.path]) tint(sq, COLORS.lastMove);

  if (s.numbers) {
    ctx.fillStyle = COLORS.number;
    ctx.font = `700 ${Math.max(9, Math.round(cell * 0.16))}px ui-monospace, Consolas, monospace`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    for (let sq = 0; sq < 32; sq++) {
      const [r, c] = displayOf(sq, s.flip);
      ctx.fillText(String(sq + 1), l.x + c * cell + cell * 0.07, l.y + r * cell + cell * 0.06);
    }
  }

  // Pieces. While animating, the mover is drawn last, along its path.
  const p = s.position;
  const anim = s.anim;
  let hidden = 0;
  if (anim) {
    hidden = bit(anim.move.from);
    const stops = [anim.move.from, ...anim.move.path];
    for (let i = 0; i < anim.move.path.length; i++) {
      if (anim.move.captures === 0 || anim.t < i + 0.5) continue;
      const [ar, ac] = [rowOf(stops[i]!), colOf(stops[i]!)];
      const [br, bc] = [rowOf(stops[i + 1]!), colOf(stops[i + 1]!)];
      hidden |= bit(squareAt((ar + br) / 2, (ac + bc) / 2));
    }
  }
  const radius = cell * 0.38;
  for (let sq = 0; sq < 32; sq++) {
    const b = bit(sq);
    if (hidden & b || !((p.red | p.white) & b)) continue;
    const [x, y] = center(sq);
    piece(ctx, x, y, radius, (p.red & b) !== 0, (p.kings & b) !== 0);
  }

  const ring = (sq: number, color: string, width: number, scale = 1.12): void => {
    const [x, y] = center(sq);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(x, y, radius * scale, 0, Math.PI * 2);
    ctx.stroke();
  };
  if (!anim) {
    for (let sq = 0; sq < 32; sq++) if (s.movable & bit(sq) && sq !== s.selected) ring(sq, COLORS.movable, Math.max(2, cell * 0.035));
    if (s.selected >= 0) ring(s.selected, COLORS.select, Math.max(3, cell * 0.07));
    for (const sq of s.entered) ring(sq, COLORS.select, Math.max(2, cell * 0.04), 0.5);
    for (let sq = 0; sq < 32; sq++) {
      if (!(s.targets & bit(sq))) continue;
      const [x, y] = center(sq);
      ctx.fillStyle = COLORS.target;
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, cell * 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  if (anim) {
    const stops = [anim.move.from, ...anim.move.path].map(center);
    const i = Math.min(Math.floor(anim.t), stops.length - 2);
    const f = Math.min(1, anim.t - i);
    const [ax, ay] = stops[i]!;
    const [bx, by] = stops[i + 1]!;
    const lift = Math.sin(Math.PI * f) * cell * 0.12 * (anim.move.captures ? 1 : 0.4);
    const fromBit = bit(anim.move.from);
    piece(ctx, ax + (bx - ax) * f, ay + (by - ay) * f - lift, radius, (p.red & fromBit) !== 0, (p.kings & fromBit) !== 0);
  }

  if (s.cursor !== null) {
    const r = Math.floor(s.cursor / 8);
    const c = s.cursor % 8;
    ctx.strokeStyle = COLORS.cursor;
    ctx.lineWidth = Math.max(3, cell * 0.07);
    const inset = ctx.lineWidth / 2;
    ctx.strokeRect(l.x + c * cell + inset, l.y + r * cell + inset, cell - inset * 2, cell - inset * 2);
  }
}

function piece(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, red: boolean, king: boolean): void {
  ctx.fillStyle = COLORS.ink;
  ctx.beginPath();
  ctx.arc(x + r * 0.1, y + r * 0.12, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = red ? COLORS.red : COLORS.white;
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = Math.max(2, r * 0.09);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = red ? COLORS.redRing : COLORS.whiteRing;
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.66, 0, Math.PI * 2);
  ctx.stroke();
  if (king) crown(ctx, x, y, r * 0.5);
}

function crown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = COLORS.crown;
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = Math.max(1.5, s * 0.14);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - s, y + s * 0.6);
  ctx.lineTo(x - s, y - s * 0.45);
  ctx.lineTo(x - s * 0.5, y + s * 0.05);
  ctx.lineTo(x, y - s * 0.7);
  ctx.lineTo(x + s * 0.5, y + s * 0.05);
  ctx.lineTo(x + s, y - s * 0.45);
  ctx.lineTo(x + s, y + s * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}
