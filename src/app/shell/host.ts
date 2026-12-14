/**
 * Runs one game: builds its Host, drives the fixed-step loop, and owns the
 * pause path every game shares (Esc / gamepad Start / on-screen button ->
 * Resume, Restart, Controls, Settings, Quit to menu).
 */

import type { Game, GameModule, Host } from '#engine/game.ts';
import { PAUSE_BUTTON } from '#engine/input/actions.ts';
import { Input } from '#engine/input/input.ts';
import { FixedLoop } from '#engine/loop.ts';
import { FrameStatsOverlay } from '#dev/frame-stats.ts';
import type { AppContext } from '../context.ts';
import { h } from '../dom.ts';
import { PauseOverlay } from './pause-overlay.ts';

/** Debug handle for Playwright (only with ?test in the URL). */
export interface TestHandle {
  ticks(): number;
  hash(): string;
  paused(): boolean;
  frameTotals(): number[];
}

declare global {
  interface Window {
    __rematch?: TestHandle;
  }
}

export function runGame(mod: GameModule, title: string, root: HTMLElement, ctx: AppContext): () => void {
  const params = new URLSearchParams(location.search);
  const stage = h('div', { class: 'game-stage', 'data-game': mod.id });
  const gameRoot = h('div', { class: 'game-root' });
  const bannerEl = h('div', { class: 'game-banner', role: 'status', 'aria-live': 'polite' });
  const pauseButton = h('button', { class: 'pause-button', type: 'button', 'aria-label': 'Pause', title: 'Pause (Esc)' }, h('span', { 'aria-hidden': 'true' }));
  stage.append(gameRoot, bannerEl, pauseButton);
  root.append(stage);

  const input = new Input(mod.input, ctx.keyboard, ctx.gamepads, ctx.settings.get().bindings[mod.id]);
  let bannerTimer = 0;

  const host: Host = {
    root: gameRoot,
    input,
    settings: ctx.settings,
    audio: ctx.audio,
    params,
    get reducedMotion() {
      return ctx.settings.reducedMotion;
    },
    banner(text, ms = 1600) {
      bannerEl.textContent = text;
      bannerEl.classList.add('show');
      clearTimeout(bannerTimer);
      bannerTimer = window.setTimeout(() => bannerEl.classList.remove('show'), ms);
    },
    pause: () => setPaused(true),
    quit: () => ctx.go('#/'),
  };

  let game: Game = mod.create(host);
  input.swallow(); // the key that launched the game must not act in it

  const overlay = new PauseOverlay(ctx, mod.id, title, {
    resume: () => setPaused(false),
    restart: () => {
      game.dispose();
      gameRoot.replaceChildren();
      game = mod.create(host);
      setPaused(false);
    },
    quit: () => ctx.go('#/'),
  });
  stage.append(overlay.el);

  const stats = new FrameStatsOverlay(stage, ctx.settings.get().showFrameStats || params.has('dev'));
  let startWasDown = true; // ignore a Start already held at launch

  const loop = new FixedLoop(
    {
      step() {
        input.sample();
        game.step();
      },
      render(alpha) {
        // Gamepad Start toggles pause; polled per frame so it works while paused.
        ctx.gamepads.poll();
        const startDown = ctx.gamepads.pads.some((p) => (p.buttons[PAUSE_BUTTON] ?? 0) > 0.5);
        if (startDown && !startWasDown) setPaused(!loop.isPaused);
        startWasDown = startDown;
        game.render(alpha);
        stats.update(loop.stats);
      },
    },
    { hz: mod.hz ?? 60 },
  );

  function setPaused(paused: boolean): void {
    if (paused === loop.isPaused) return;
    loop.setPaused(paused);
    overlay.setOpen(paused);
    gameRoot.inert = paused;
    pauseButton.hidden = paused;
    ctx.nav.enabled = paused;
    ctx.keyboard.capturing = !paused;
    if (!paused) input.swallow(); // the button that chose "Resume" must not act in the game
    game.onPause?.(paused);
  }

  const onKey = (e: KeyboardEvent): void => {
    if (e.code !== 'Escape' || e.repeat) return;
    e.preventDefault();
    if (!loop.isPaused) setPaused(true);
    else overlay.back();
  };
  const onVisibility = (): void => {
    if (document.hidden && mod.realtime) setPaused(true);
  };
  const unsubscribe = ctx.settings.subscribe((s) => {
    input.setOverrides(s.bindings[mod.id]);
    stats.setVisible(s.showFrameStats || params.has('dev'));
  });

  pauseButton.addEventListener('click', () => setPaused(true));
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisibility);
  ctx.nav.enabled = false;
  loop.start();

  if (params.has('test')) {
    window.__rematch = {
      ticks: () => loop.ticks,
      hash: () => game.stateHash(),
      paused: () => loop.isPaused,
      frameTotals: () => loop.stats.totals(),
    };
  }

  return () => {
    loop.stop();
    game.dispose();
    overlay.dispose();
    unsubscribe();
    clearTimeout(bannerTimer);
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisibility);
    ctx.keyboard.capture = new Set();
    ctx.keyboard.capturing = true;
    ctx.nav.enabled = true;
    delete window.__rematch;
    stage.remove();
  };
}
