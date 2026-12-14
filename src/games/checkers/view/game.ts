/**
 * The checkers controller: owns the match, turns input (mouse, keyboard,
 * gamepad) into moves, asks the computer for its moves, and keeps the board,
 * start screen and side panel in step.
 */

import { createCanvas } from '#engine/canvas.ts';
import type { Game, Host } from '#engine/game.ts';
import type { Tone } from '#engine/audio.ts';
import type { Reply, Request } from '../ai/worker.ts';
import { DEFAULT_LEVEL, HOP_MS, LEVELS, MIN_THINK_MS, REPEAT_DELAY, REPEAT_EVERY } from '../config.ts';
import { bit, RED, setup, START, WHITE, type Position, type Side } from '../sim/board.ts';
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

/** Worst case for one frame: 24 kings, every piece ringed, every empty square a target, numbers, cursor. */
const BENCH_SCENE = {
  position: { ...START, kings: (START.red | START.white) >>> 0 },
  flip: true,
  cursor: 27,
  selected: 9,
  movable: (START.red | START.white) >>> 0,
  targets: 0x000ff000,
  entered: [12, 16, 13],
  lastMove: { from: 8, path: [12, 16, 13], captures: 0 },
  anim: null,
  numbers: true,
};

interface Options {
  vsComputer: boolean;
  human: Side;
  level: number;
}

export function createCheckers(host: Host): Game {
  const { root, input } = host;
  const testMode = host.params.has('test');
  /** ?bench: draw the most expensive frame every frame (see bench/frame.ts). */
  const bench = host.params.has('bench');

  // ---- DOM: board on the left (or top), side panel on the right (or below).
  const layoutEl = el('div', 'ck-layout');
  const boardEl = el('div', 'ck-board');
  const side = el('aside', 'ck-side');
  const turn = el('p', 'ck-turn');
  const note = el('p', 'ck-note');
  const moveList = el('ol', 'ck-moves');
  moveList.setAttribute('aria-label', 'Moves');
  const actions = el('div', 'ck-actions');
  const undoBtn = el('button', 'btn', 'Undo');
  const newBtn = el('button', 'btn', 'New game');
  const help = el('p', 'ck-help', 'Click a piece, then where it goes. Keyboard: arrows and Enter. U undoes.');
  const live = el('div', 'sr-only');
  live.setAttribute('aria-live', 'polite');
  actions.append(undoBtn, newBtn);
  side.append(turn, note, moveList, actions, help, live);

  const resultEl = el('div', 'ck-panel ck-result');
  const resultTitle = el('p', 'ck-result-title');
  const resultDetail = el('p', 'ck-result-detail');
  const rematchBtn = el('button', 'btn btn-primary', 'Rematch');
  const menuBtn = el('button', 'btn', 'Menu');
  const resultActions = el('div', 'ck-actions');
  resultActions.append(rematchBtn, menuBtn);
  resultEl.append(resultTitle, resultDetail, resultActions, el('p', 'ck-help', 'Enter: rematch with colors swapped'));
  resultEl.hidden = true;

  // Start screen: three rows of choices, then Start.
  const opts: Options = { vsComputer: true, human: RED, level: DEFAULT_LEVEL };
  const startEl = el('div', 'ck-panel ck-start');
  const rows = [
    { label: 'Opponent', choices: ['Computer', 'Two players'] },
    { label: 'Play as', choices: ['Red (moves first)', 'White'] },
    { label: 'Level', choices: LEVELS.map((l) => l.name) },
  ].map(({ label, choices }) => {
    const row = el('div', 'ck-row');
    const seg = el('div', 'ck-seg');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', label);
    const buttons = choices.map((c) => el('button', 'btn btn-small', c));
    seg.append(...buttons);
    row.append(el('p', 'ck-row-label', label), seg);
    return { row, buttons };
  });
  const startBtn = el('button', 'btn btn-primary', 'Start');
  startEl.append(
    el('p', 'ck-result-title', 'Checkers'),
    ...rows.map((r) => r.row),
    startBtn,
    el('p', 'ck-help', 'Arrows choose, Enter starts.'),
  );
  let focusRow = 0;
  const chosen = (): number[] => [opts.vsComputer ? 0 : 1, opts.human, opts.level];
  const rowEnabled = (i: number): boolean => i === 0 || i === 3 || opts.vsComputer;
  const choose = (rowIndex: number, value: number): void => {
    if (rowIndex === 0) opts.vsComputer = value === 0;
    if (rowIndex === 1) opts.human = value === 0 ? RED : WHITE;
    if (rowIndex === 2) opts.level = value;
    refreshStart();
  };
  rows.forEach((r, i) => r.buttons.forEach((b, v) => b.addEventListener('click', () => choose(i, v))));

  boardEl.append(resultEl, startEl);
  layoutEl.append(boardEl, side);
  root.append(layoutEl);
  const fc = createCanvas(boardEl, 'Checkers board');
  boardEl.prepend(fc.canvas);

  // ---- State.
  const custom = testMode ? host.params.get('setup') : null;
  let firstStart: Position | null = custom ? setup(JSON.parse(custom) as Parameters<typeof setup>[0]) : null;
  let match = new Match();
  let flip = true; // true: Red at the bottom, its single corner on the near left (rule 1.4)
  let selected = -1;
  let entered: number[] = [];
  let cursor = 5 * 8 + 0;
  let showCursor = false;
  let anim: { move: Move; before: Position; start: number } | null = null;
  let tick = 0;
  let noteText = '';
  let noteUntil = 0;
  let listed = -1;
  const held = new Map<string, number>();
  const hopTicks = (): number => (host.reducedMotion ? 0 : Math.round(HOP_MS / TICK_MS));

  // ---- The computer, in a Web Worker created on first use.
  let worker: Worker | null = null;
  let requestId = 0;
  let freshGame = true;
  /** The computer's move in progress: played once it arrives and `at` has passed. */
  let pending: { id: number; at: number; move: Move | null } | null = null;
  let lastReply: Reply | null = null;

  const starting = (): boolean => !startEl.hidden;
  const computerTurn = (): boolean => opts.vsComputer && !match.result && match.position.turn !== opts.human;
  const humanCanMove = (): boolean => !starting() && !match.result && !computerTurn() && !anim;

  function think(): void {
    if (!computerTurn() || pending || starting()) return;
    if (!worker) {
      worker = new Worker(new URL('../ai/worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<Reply>) => {
        if (!pending || e.data.id !== pending.id) return;
        lastReply = e.data;
        pending.move = match.legal.find((m) => m.from === e.data.from && m.path.join() === e.data.path.join()) ?? null;
        refresh();
      };
      freshGame = true;
    }
    const id = ++requestId;
    pending = { id, at: tick + Math.round(MIN_THINK_MS / TICK_MS), move: null };
    const request: Request = {
      id,
      position: match.position,
      history: match.positions.slice(-match.quietPlies - 1, -1),
      level: opts.level,
      seed: (Math.random() * 2 ** 32) >>> 0,
      fresh: freshGame,
    };
    freshGame = false;
    worker.postMessage(request);
  }

  /** Drops the computer's move in progress; a search still running is stopped. */
  function cancelThinking(): void {
    if (pending && !pending.move) {
      worker?.terminate();
      worker = null;
    }
    pending = null;
  }

  const candidates = (): Move[] =>
    match.legal.filter((m) => m.from === selected && entered.every((s, i) => m.path[i] === s));

  const flash = (text: string): void => {
    noteText = text;
    noteUntil = tick + 180;
    host.audio.play(...SFX['deny']!);
    refresh();
  };

  function titleOf(r: Result): string {
    if (!opts.vsComputer || r.kind === 'draw') return resultText(r)[0];
    return r.winner === opts.human ? 'You win' : 'The computer wins';
  }

  function refreshStart(): void {
    const values = chosen();
    rows.forEach((r, i) => {
      r.row.classList.toggle('is-disabled', !rowEnabled(i));
      r.row.classList.toggle('is-focus', i === focusRow && showCursor);
      r.buttons.forEach((b, v) => {
        b.setAttribute('aria-pressed', String(values[i] === v));
        b.disabled = !rowEnabled(i);
      });
    });
    startBtn.classList.toggle('is-focus', focusRow === 3 && showCursor);
    if (testMode) root.dataset['options'] = JSON.stringify(opts);
  }

  function refreshMoves(): void {
    const history = match.history;
    if (history.length === listed) return;
    listed = history.length;
    const items: HTMLLIElement[] = [];
    for (let i = 0; i < history.length; i += 2) {
      const li = el('li', 'ck-move');
      li.append(el('span', '', notation(history[i]!)), el('span', '', history[i + 1] ? notation(history[i + 1]!) : ''));
      items.push(li);
    }
    moveList.replaceChildren(...items);
    moveList.scrollTop = moveList.scrollHeight;
  }

  function refresh(): void {
    layoutEl.classList.toggle('is-starting', starting());
    const p = match.position;
    const legal = humanCanMove() ? match.legal : [];
    const compulsory = legal.length > 0 && legal[0]!.captures !== 0;
    if (match.result) turn.textContent = titleOf(match.result);
    else if (computerTurn()) turn.textContent = 'Computer is thinking…';
    else if (opts.vsComputer) turn.textContent = `Your move (${NAME[p.turn]})`;
    else turn.textContent = `${NAME[p.turn]} to move`;
    turn.dataset['side'] = match.result ? '' : String(p.turn);
    let text = '';
    if (tick < noteUntil) text = noteText;
    else if (entered.length > 0) text = 'Keep jumping: the capture must be completed.';
    else if (compulsory) text = 'A capture is compulsory.';
    note.textContent = text;
    undoBtn.disabled = !canUndo();
    refreshMoves();

    const showResult = match.result !== null && anim === null;
    if (showResult !== !resultEl.hidden) {
      resultEl.hidden = !showResult;
      if (showResult) {
        resultTitle.textContent = titleOf(match.result!);
        resultDetail.textContent = resultText(match.result!)[1];
      }
    }
    if (testMode) {
      const cellOf = (sq: number): number => {
        const [r, c] = displayOf(sq, flip);
        return r * 8 + c;
      };
      root.dataset['screen'] = starting() ? 'start' : 'play';
      root.dataset['legal'] = JSON.stringify(legal.map((m) => [m.from, ...m.path].map(cellOf)));
      root.dataset['cursor'] = String(cursor);
      root.dataset['busy'] = anim || pending ? '1' : '';
      root.dataset['result'] = match.result ? match.result.kind : '';
      root.dataset['plies'] = String(match.history.length);
      root.dataset['human'] = opts.vsComputer ? String(opts.human) : '';
      if (lastReply) root.dataset['think'] = JSON.stringify({ ms: Math.round(lastReply.ms), depth: lastReply.depth, nodes: lastReply.nodes });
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
      said += ` ${titleOf(match.result)}. ${resultText(match.result)[1]}`;
      host.audio.play(...SFX['end']!.map((t) => ({ ...t, delay: (t.delay ?? 0) + 0.3 })));
    }
    live.textContent = said;
    think();
    refresh();
  }

  function activate(cell: number): void {
    if (!humanCanMove()) return;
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

  /** Against the computer, Undo takes back the computer's reply too, so it is your move again. */
  function canUndo(): boolean {
    if (starting()) return false;
    return match.history.length >= (opts.vsComputer && opts.human === WHITE ? 2 : 1);
  }

  function undo(): void {
    if (!canUndo()) return;
    cancelThinking();
    anim = null;
    do match.undo();
    while (opts.vsComputer && match.position.turn !== opts.human && match.history.length > 0);
    selected = -1;
    entered = [];
    think();
    refresh();
  }

  /** Starts a game with the current options. */
  function begin(): void {
    cancelThinking();
    startEl.hidden = true;
    match = new Match(firstStart ?? START);
    firstStart = null;
    flip = !opts.vsComputer || opts.human === RED;
    selected = -1;
    entered = [];
    anim = null;
    listed = -1;
    freshGame = true;
    live.textContent = opts.vsComputer ? `New game. You play ${NAME[opts.human]}.` : 'New game. Red to move.';
    think();
    refresh();
  }

  function rematch(): void {
    if (opts.vsComputer) opts.human = opts.human === RED ? WHITE : RED;
    begin();
  }

  function showStart(): void {
    cancelThinking();
    anim = null;
    match = new Match();
    resultEl.hidden = true;
    startEl.hidden = false;
    focusRow = 3;
    refreshStart();
    refresh();
  }

  function moveCursor(dr: number, dc: number): void {
    showCursor = true;
    const r = Math.min(7, Math.max(0, Math.floor(cursor / 8) + dr));
    const c = Math.min(7, Math.max(0, (cursor % 8) + dc));
    cursor = r * 8 + c;
    if (testMode) root.dataset['cursor'] = String(cursor);
  }

  /** Start screen: up and down move between rows, left and right change the choice. */
  function startInput(dr: number, dc: number): void {
    showCursor = true;
    if (dr !== 0) {
      let i = focusRow;
      do i = Math.min(3, Math.max(0, i + dr));
      while (!rowEnabled(i) && i > 0 && i < 3);
      focusRow = i;
    }
    if (dc !== 0 && focusRow < 3) {
      const n = rows[focusRow]!.buttons.length;
      choose(focusRow, Math.min(n - 1, Math.max(0, chosen()[focusRow]! + dc)));
    }
    refreshStart();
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
  newBtn.addEventListener('click', showStart);
  startBtn.addEventListener('click', begin);
  rematchBtn.addEventListener('click', rematch);
  menuBtn.addEventListener('click', () => host.quit());

  if (firstStart || bench) begin();
  else showStart();

  return {
    step() {
      tick++;
      if (anim && tick - anim.start >= anim.move.path.length * hopTicks()) {
        anim = null;
        refresh();
      }
      if (pending?.move && !anim && tick >= pending.at) {
        const m = pending.move;
        pending = null;
        commit(m);
      }
      if (noteUntil === tick) refresh();
      const dr = (repeat('down') ? 1 : 0) - (repeat('up') ? 1 : 0);
      const dc = (repeat('right') ? 1 : 0) - (repeat('left') ? 1 : 0);
      if (starting()) {
        if (dr || dc) startInput(dr, dc);
        if (input.pressed('select')) begin();
        return;
      }
      if (dr || dc) moveCursor(dr, dc);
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
      if (bench) {
        draw(fc, BENCH_SCENE);
        return;
      }
      const cands = selected >= 0 ? candidates() : [];
      let targets = 0;
      for (const m of cands) targets |= bit(m.path[entered.length]!);
      let movable = 0;
      if (selected < 0 && entered.length === 0 && humanCanMove()) for (const m of match.legal) movable |= bit(m.from);
      const history = match.history;
      draw(fc, {
        position: anim ? anim.before : match.position,
        flip,
        cursor: showCursor && !starting() ? cursor : null,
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
      worker?.terminate();
      fc.canvas.removeEventListener('pointerdown', onPointer);
      fc.dispose();
      layoutEl.remove();
    },
  };
}
