/** Tuned constants for checkers: look, timing, controls. */

import type { InputSpec } from '#engine/input/actions.ts';

/** Classic tournament colors (WCDF rules 1.2 and 1.9): green and cream board, red and white men. */
export const COLORS = {
  light: '#efe5cc',
  dark: '#2f6a4c',
  frame: '#1d1b26',
  red: '#d23a2c',
  redRing: '#9e2318',
  white: '#f7f3ea',
  whiteRing: '#b9b2a2',
  crown: '#f2b632',
  ink: '#1d1b26',
  number: 'rgb(239 229 204 / 0.55)',
  lastMove: '#4f8a64',
  target: '#f2b632',
  select: '#f2b632',
  movable: 'rgb(242 182 50 / 0.9)',
  cursor: '#2f6fdb',
} as const;

/** Milliseconds per hop when a piece moves; 0 with reduced motion. */
export const HOP_MS = 150;
/** The computer waits at least this long before moving, so its reply reads as a move. */
export const MIN_THINK_MS = 450;
/** Held cursor keys repeat after this many ticks, then every REPEAT_EVERY ticks. */
export const REPEAT_DELAY = 18;
export const REPEAT_EVERY = 5;

export const INPUT: InputSpec = {
  actions: [
    { id: 'up', label: 'Cursor up' },
    { id: 'down', label: 'Cursor down' },
    { id: 'left', label: 'Cursor left' },
    { id: 'right', label: 'Cursor right' },
    { id: 'select', label: 'Select / move' },
    { id: 'cancel', label: 'Cancel' },
    { id: 'undo', label: 'Undo' },
  ],
  keyboard: [
    {
      up: [{ key: 'ArrowUp' }, { key: 'KeyW' }],
      down: [{ key: 'ArrowDown' }, { key: 'KeyS' }],
      left: [{ key: 'ArrowLeft' }, { key: 'KeyA' }],
      right: [{ key: 'ArrowRight' }, { key: 'KeyD' }],
      select: [{ key: 'Enter' }, { key: 'Space' }],
      cancel: [{ key: 'Backspace' }, { key: 'KeyX' }],
      undo: [{ key: 'KeyU' }],
    },
  ],
  gamepad: {
    up: [{ button: 12 }, { axis: 1, dir: -1 }],
    down: [{ button: 13 }, { axis: 1, dir: 1 }],
    left: [{ button: 14 }, { axis: 0, dir: -1 }],
    right: [{ button: 15 }, { axis: 0, dir: 1 }],
    select: [{ button: 0 }],
    cancel: [{ button: 1 }],
    undo: [{ button: 2 }],
  },
};

/**
 * Computer levels, weakest first. Depth and node limits make each level
 * deterministic for a given seed; Strong also stops at 2 s in the browser.
 * Noise (in hundredths of a man) blurs the weaker levels' judgment.
 */
export const LEVELS = [
  { name: 'Beginner', depth: 1, nodes: Infinity, noise: 120, ms: 0 },
  { name: 'Casual', depth: 3, nodes: Infinity, noise: 40, ms: 0 },
  { name: 'Club', depth: 5, nodes: Infinity, noise: 10, ms: 0 },
  { name: 'Expert', depth: 9, nodes: Infinity, noise: 0, ms: 0 },
  { name: 'Strong', depth: 64, nodes: 1_500_000, noise: 0, ms: 2000 },
] as const;
/** Level preselected on the start screen: Club. */
export const DEFAULT_LEVEL = 2;
