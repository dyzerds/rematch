/**
 * The checkers controller: owns the match, turns input (mouse, keyboard,
 * gamepad) into moves, and keeps the board and side panel in step.
 */

import { createCanvas } from '#engine/canvas.ts';
import type { Game, Host } from '#engine/game.ts';
import type { Tone } from '#engine/audio.ts';
import { HOP_MS, REPEAT_DELAY, REPEAT_EVERY } from '../config.ts';
import { bit, RED, type Position, type Side } from '../sim/board.ts';
import { Match, type Result } from '../sim/match.ts';
import { dest, notation, type Move } from '../sim/moves.ts';
import { cellAt, displayOf, draw, layoutOf, squareOfCell } from './board-view.ts';
import './checkers.css';

const TICK_MS = 1000 / 60;
const NAME: Record<Side, string> = { 0: 'Red', 1: 'White' };

const SFX: Record<string, Tone[]> = {
  move: [{ wave: 'triangle', freq: 340, freqEnd: 230, duration: 0.07, gain: 0.35 }],
  capture: [
    { wave: 'noise', freq: 0, duration: 0.07, gain: 0.25 },
    { wave: 'square', freq: 190, freqEnd: 95, duration: 0.11, gain: 0.12 },
  ],
  crown: [
    { wave: 'triangle', freq: 523, duration: 0.09, gain: 0.3 },
    { wave: 'triangle', freq: 659, duration: 0.09, gain: 0.3, delay: 0.08 },
    { wave: 'triangle', freq: 784, duration: 0.14, gain: 0.3, delay: 0.16 },
  ],
  end: [
    { wave: 'triangle', freq: 392, duration: 0.14, gain: 0.3 },
    { wave: 'triangle', freq: 523, duration: 0.14, gain: 0.3, delay: 0.12 },
    { wave: 'triangle', freq: 659, duration: 0.3, gain: 0.3, delay: 0.24 },
  ],
  deny: [{ wave: 'sawtooth', freq: 110, duration: 0.08, gain: 0.1 }],
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}

export function resultText(r: Result): [string, string] {
  if (r.kind === 'win') {
    const loser = NAME[r.winner === RED ? 1 : 0];
    return [`${NAME[r.winner]} wins`, r.reason === 'resignation' ? `${loser} resigned.` : `${loser} has no moves left.`];
  }
  if (r.reason === 'repetition') return ['Draw', 'The same position occurred three times.'];
  if (r.reason === 'forty-moves') return ['Draw', 'Forty moves each without a man moving or a capture.'];
  return ['Draw', 'Agreed.'];
}

export function createCheckers(host: Host): Game {
  const { root, input } = host;
  const testMode = host.params.has('test');

  // ---- DOM: board on the left (or top), side panel on the right (or below).
  const layoutEl = el('div', 'ck-layout');
  const boardEl = el('div', 'ck-board');
  const side = el('aside', 'ck-side');
  const turn = el('p', 'ck-turn');
  const note = el('p', 'ck-note');
  const actions = el('div', 'ck-actions');
  const undoBtn = el('button', 'btn', 'Undo');
  const newBtn = el('button', 'btn', 'New game');
  const help = el('p', 'ck-help', 'Click a piece, then where it goes. Keyboard: arrows and Enter. U undoes.');
  const live = el('div', 'sr-only');
  live.setAttribute('aria-live', 'polite');
  actions.append(undoBtn, newBtn);
  side.append(turn, note, actions, help, live);

  const resultEl = el('div', 'ck-result');
  const resultTitle = el('p', 'ck-result-title');
  const resultDetail = el('p', 'ck-result-detail');
  const rematchBtn = el('button', 'btn btn-primary', 'Rematch');
  const menuBtn = el('button', 'btn', 'Menu');
  const resultActions = el('div', 'ck-actions');
  resultActions.append(rematchBtn, menuBtn);
  resultEl.append(resultTitle, resultDetail, resultActions, el('p', 'ck-help', 'Enter: rematch'));
  resultEl.hidden = true;
  boardEl.append(resultEl);
  layoutEl.append(boardEl, side);
  root.append(layoutEl);
  const fc = createCanvas(boardEl, 'Checkers board');
  boardEl.prepend(fc.canvas);

  // ---- State.
  let match = new Match();
  const flip = true; // Red at the bottom, its single corner on the near left (rule 1.4)
  let selected = -1;
  let entered: number[] = [];
  let cursor = 5 * 8 + 0;
  let showCursor = false;
  let anim: { move: Move; before: Position; start: number } | null = null;
  let tick = 0;
  let noteText = '';
  let noteUntil = 0;
  const held = new Map<string, number>();
  const hopTicks = (): number => (host.reducedMotion ? 0 : Math.round(HOP_MS / TICK_MS));

  const candidates = (): Move[] =>
    match.legal.filter((m) => m.from === selected && entered.every((s, i) => m.path[i] === s));

  const flash = (text: string): void => {
    noteText = text;
    noteUntil = tick + 180;
    host.audio.play(...SFX['deny']!);
    refresh();
  };

  function refresh(): void {
    const p = match.position;
    const legal = match.legal;
    const compulsory = legal.length > 0 && legal[0]!.captures !== 0;
    turn.textContent = match.result ? resultText(match.result)[0] : `${NAME[p.turn]} to move`;
    turn.dataset['side'] = match.result ? '' : String(p.turn);
    let text = '';
    if (tick < noteUntil) text = noteText;
    else if (entered.length > 0) text = 'Keep jumping: the capture must be completed.';
    else if (compulsory) text = 'A capture is compulsory.';
    note.textContent = text;
    undoBtn.disabled = match.history.length === 0;

    const showResult = match.result !== null && anim === null;
    if (showResult !== !resultEl.hidden) {
      resultEl.hidden = !showResult;
      if (showResult) [resultTitle.textContent, resultDetail.textContent] = resultText(match.result!);
    }
    if (testMode) {
      const cellOf = (sq: number): number => {
        const [r, c] = displayOf(sq, flip);
        return r * 8 + c;
      };
      root.dataset['legal'] = JSON.stringify(legal.map((m) => [m.from, ...m.path].map(cellOf)));
      root.dataset['cursor'] = String(cursor);
      root.dataset['busy'] = anim ? '1' : '';
      root.dataset['result'] = match.result ? match.result.kind : '';
    }
  }

  function commit(m: Move): void {
    const before = match.position;
    match.play(m);
    selected = -1;
    entered = [];
    anim = hopTicks() > 0 ? { move: m, before, start: tick } : null;
    const crowned = (before.kings & bit(m.from)) === 0 && (match.position.kings & bit(dest(m))) !== 0;
    host.audio.play(...SFX[m.captures ? 'capture' : 'move']!);
    if (crowned) host.audio.play(...SFX['crown']!.map((t) => ({ ...t, delay: (t.delay ?? 0) + 0.12 })));
    let said = `${NAME[before.turn]} ${notation(m).replaceAll('x', ' takes ').replaceAll('-', ' to ')}${crowned ? ', crowned' : ''}.`;
    if (match.result) {
      said += ` ${resultText(match.result).join('. ')}`;
      host.audio.play(...SFX['end']!.map((t) => ({ ...t, delay: (t.delay ?? 0) + 0.3 })));
    }
    live.textContent = said;
    refresh();
  }

  function activate(cell: number): void {
    if (anim || match.result) return;
    const sq = squareOfCell(Math.floor(cell / 8), cell % 8, flip);
    const legal = match.legal;
    if (entered.length === 0 && sq >= 0 && legal.some((m) => m.from === sq)) {
      selected = selected === sq ? -1 : sq;
      refresh();
      return;
    }
    if (selected < 0) {
      const p = match.position;
      const mine = p.turn === RED ? p.red : p.white;
      if (sq >= 0 && mine & bit(sq)) flash(legal[0]?.captures ? 'A capture is compulsory: move a highlighted piece.' : 'That piece has no move.');
      return;
    }
    const cands = candidates();
    const next = cands.filter((m) => m.path[entered.length] === sq);
    if (next.length > 0) {
      entered = [...entered, sq];
      const full = next.find((m) => m.path.length === entered.length);
      if (full) commit(full);
      else refresh();
      return;
    }
    const ends = cands.filter((m) => dest(m) === sq);
    if (ends.length === 1) commit(ends[0]!);
    else if (ends.length > 1) flash('More than one route ends there: choose the next landing square.');
    else if (entered.length === 0) {
      selected = -1;
      refresh();
    }
  }

  function cancel(): void {
    if (entered.length > 0) entered = entered.slice(0, -1);
    else selected = -1;
    refresh();
  }

  function undo(): void {
    anim = null;
    if (!match.undo()) return;
    selected = -1;
    entered = [];
    refresh();
  }

  function rematch(): void {
    match = new Match();
    selected = -1;
    entered = [];
    anim = null;
    live.textContent = 'New game. Red to move.';
    refresh();
  }

  function moveCursor(dr: number, dc: number): void {
    showCursor = true;
    const r = Math.min(7, Math.max(0, Math.floor(cursor / 8) + dr));
    const c = Math.min(7, Math.max(0, (cursor % 8) + dc));
    cursor = r * 8 + c;
    if (testMode) root.dataset['cursor'] = String(cursor);
  }

  /** True on press and then at the repeat rate while held. */
  function repeat(action: string): boolean {
    if (!input.down(action)) {
      held.delete(action);
      return false;
    }
    const t = (held.get(action) ?? -1) + 1;
    held.set(action, t);
    return t === 0 || (t >= REPEAT_DELAY && (t - REPEAT_DELAY) % REPEAT_EVERY === 0);
  }

  // ---- Pointer and buttons.
  const onPointer = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const r = fc.canvas.getBoundingClientRect();
    const cell = cellAt(layoutOf(fc), e.clientX - r.left, e.clientY - r.top);
    if (cell < 0) return;
    showCursor = false;
    cursor = cell;
    activate(cell);
  };
  fc.canvas.addEventListener('pointerdown', onPointer);
  undoBtn.addEventListener('click', undo);
  newBtn.addEventListener('click', rematch);
  rematchBtn.addEventListener('click', rematch);
  menuBtn.addEventListener('click', () => host.quit());

  refresh();

  return {
    step() {
      tick++;
      if (anim && tick - anim.start >= anim.move.path.length * hopTicks()) {
        anim = null;
        refresh();
      }
      if (noteUntil === tick) refresh();
      if (repeat('up')) moveCursor(-1, 0);
      if (repeat('down')) moveCursor(1, 0);
      if (repeat('left')) moveCursor(0, -1);
      if (repeat('right')) moveCursor(0, 1);
      if (input.pressed('undo')) undo();
      if (input.pressed('select')) {
        if (match.result && !anim) rematch();
        else {
          showCursor = true;
          activate(cursor);
        }
      }
      if (input.pressed('cancel')) cancel();
    },

    render(alpha) {
      const cands = selected >= 0 ? candidates() : [];
      let targets = 0;
      for (const m of cands) targets |= bit(m.path[entered.length]!);
      let movable = 0;
      if (selected < 0 && entered.length === 0) for (const m of match.legal) movable |= bit(m.from);
      const history = match.history;
      draw(fc, {
        position: anim ? anim.before : match.position,
        flip,
        cursor: showCursor ? cursor : null,
        selected,
        movable: movable >>> 0,
        targets: targets >>> 0,
        entered,
        lastMove: history[history.length - 1] ?? null,
        anim: anim ? { move: anim.move, t: (tick - anim.start + alpha) / Math.max(1, hopTicks()) } : null,
        numbers: true,
      });
    },

    stateHash: () => match.hash(),

    dispose() {
      fc.canvas.removeEventListener('pointerdown', onPointer);
      fc.dispose();
      layoutEl.remove();
    },
  };
}
