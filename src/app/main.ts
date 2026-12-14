/** Boot: shared services, routing, and the screen for the current URL. */

import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import { Audio } from '#engine/audio.ts';
import { Gamepads } from '#engine/input/gamepad.ts';
import { Keyboard } from '#engine/input/keyboard.ts';
import { SettingsStore, type KeyValueStorage } from '#engine/settings.ts';
import type { AppContext } from './context.ts';
import { h } from './dom.ts';
import { Nav } from './nav.ts';
import { findGame } from './registry.ts';
import { parseRoute, type Route } from './router.ts';
import { controlsScreen } from './screens/controls.ts';
import { inputTesterScreen } from './screens/input-tester.ts';
import { menuScreen } from './screens/menu.ts';
import { settingsScreen } from './screens/settings.ts';
import { runGame } from './shell/host.ts';

function safeStorage(): KeyValueStorage | null {
  try {
    const s = window.localStorage;
    s.getItem('probe');
    return s;
  } catch {
    return null; // storage blocked: settings last for this visit only
  }
}

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const settings = new SettingsStore(safeStorage(), () => reducedMotionQuery.matches);
const audio = new Audio();
const keyboard = new Keyboard();
const gamepads = new Gamepads();
const nav = new Nav(gamepads);
const root = document.getElementById('app') as HTMLElement;

const ctx: AppContext = {
  settings,
  audio,
  keyboard,
  gamepads,
  nav,
  go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  },
};

function applySettings(): void {
  audio.setVolumes(settings.get().volume);
  document.documentElement.dataset['reducedMotion'] = String(settings.reducedMotion);
}

let cleanup: (() => void) | null = null;
let current: Route = { name: 'menu' };

function render(): void {
  cleanup?.();
  cleanup = null;
  root.replaceChildren();
  current = parseRoute(location.hash);
  nav.scope = root;
  nav.enabled = true;
  nav.onBack = current.name === 'menu' ? null : () => ctx.go('#/');
  const route = current;

  switch (route.name) {
    case 'menu':
      document.title = 'Rematch';
      cleanup = menuScreen(root, ctx, undefined);
      break;
    case 'settings':
      document.title = 'Settings · Rematch';
      cleanup = settingsScreen(root, ctx, { embedded: false });
      break;
    case 'controls':
      document.title = 'Controls · Rematch';
      cleanup = controlsScreen(root, ctx, { id: route.id, embedded: false });
      break;
    case 'input':
      document.title = 'Input tester · Rematch';
      cleanup = inputTesterScreen(root, ctx, undefined);
      break;
    case 'play':
      void play(route.id);
      break;
  }
}

async function play(id: string): Promise<void> {
  const entry = findGame(id);
  if (!entry?.load) {
    ctx.go('#/');
    return;
  }
  document.title = `${entry.title} · Rematch`;
  root.append(h('p', { class: 'loading', role: 'status' }, `Loading ${entry.title}…`));
  try {
    const mod = await entry.load();
    if (current.name !== 'play' || current.id !== id) return; // navigated away while loading
    root.replaceChildren();
    cleanup = runGame(mod, entry.title, root, ctx);
  } catch (err) {
    console.warn('Game failed to load', err);
    root.replaceChildren(
      h('div', { class: 'screen narrow' },
        h('h1', {}, `${entry.title} could not load`),
        h('p', {}, 'Check your connection and try again.'),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => render() }, 'Retry'),
        h('a', { class: 'btn', href: '#/' }, 'Back to menu'),
      ),
    );
  }
}

/** Esc leaves secondary screens (games handle Esc themselves via the pause menu). */
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !e.defaultPrevented && current.name !== 'menu' && current.name !== 'play') ctx.go('#/');
});

/** Browsers keep audio suspended until a user gesture. */
const unlock = (): void => audio.unlock();
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

settings.subscribe(applySettings);
reducedMotionQuery.addEventListener('change', applySettings);
applySettings();
keyboard.attach(window);
nav.start();
window.addEventListener('hashchange', render);
render();
