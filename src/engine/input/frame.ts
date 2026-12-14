/**
 * Packed per-tick input for one slot: [buttonMask, axis0, axis1, ...].
 *
 * buttonMask has bit i set when the i-th button action (in spec order) is
 * held. Axis values are the axis actions (in spec order) quantized to integers
 * in [-127, 127], so sims see exactly the same numbers live and in replays.
 * Pure data: safe to import from sims.
 */

import type { ActionDef } from './actions.ts';

export type PackedFrame = readonly number[];

export const AXIS_SCALE = 127;

/** Bit index (button actions) or axis index (axis actions) for each action id. */
export function actionIndex(actions: readonly ActionDef[]): Record<string, number> {
  const out: Record<string, number> = {};
  let bit = 0;
  let axis = 0;
  for (const a of actions) out[a.id] = a.kind === 'axis' ? axis++ : bit++;
  if (bit > 31) throw new RangeError('At most 31 button actions per game');
  return out;
}

export function isDown(frame: PackedFrame, bit: number): boolean {
  return (((frame[0] ?? 0) >>> bit) & 1) === 1;
}

/** Axis value in [-1, 1]. */
export function axisOf(frame: PackedFrame, axis: number): number {
  return (frame[1 + axis] ?? 0) / AXIS_SCALE;
}

export function quantizeAxis(v: number): number {
  return Math.round(Math.max(-1, Math.min(1, v)) * AXIS_SCALE);
}

export const EMPTY_FRAME: PackedFrame = [0];
