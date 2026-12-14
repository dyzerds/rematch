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
