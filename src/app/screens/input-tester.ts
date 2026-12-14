/** Live view of what games would receive from each keyboard layout and gamepad. */

import type { Device, InputSpec } from '#engine/input/actions.ts';
import { PAD_BUTTON_NAMES } from '#engine/input/gamepad.ts';
import { Input } from '#engine/input/input.ts';
import type { Screen } from '../context.ts';
import { h } from '../dom.ts';

// Movement is two axes (keys, d-pad and stick all feed them), so no key is
// bound to two actions. Buttons: confirm, back, and a spare to test rebinding.
export const TESTER_INPUT: InputSpec = {
  actions: [
    { id: 'moveX', label: 'Move left/right', kind: 'axis' },
    { id: 'moveY', label: 'Move up/down', kind: 'axis' },
    { id: 'confirm', label: 'Confirm' },
    { id: 'back', label: 'Back' },
    { id: 'special', label: 'Special' },
  ],
  keyboard: [
    {
      moveX: { neg: [{ key: 'KeyA' }], pos: [{ key: 'KeyD' }] },
      moveY: { neg: [{ key: 'KeyW' }], pos: [{ key: 'KeyS' }] },
      confirm: [{ key: 'Space' }],
      back: [{ key: 'KeyQ' }],
      special: [{ key: 'KeyE' }],
    },
    {
      moveX: { neg: [{ key: 'ArrowLeft' }], pos: [{ key: 'ArrowRight' }] },
      moveY: { neg: [{ key: 'ArrowUp' }], pos: [{ key: 'ArrowDown' }] },
      confirm: [{ key: 'Enter' }],
      back: [{ key: 'Backspace' }],
      special: [{ key: 'ShiftRight' }],
    },
  ],
  gamepad: {
    moveX: { neg: [{ axis: 0, dir: -1 }, { button: 14 }], pos: [{ axis: 0, dir: 1 }, { button: 15 }] },
    moveY: { neg: [{ axis: 1, dir: -1 }, { button: 12 }], pos: [{ axis: 1, dir: 1 }, { button: 13 }] },
    confirm: [{ button: 0 }],
    back: [{ button: 1 }],
    special: [{ button: 2 }],
  },
};

const SLOTS: { label: string; device: Device; pad: number | null }[] = [
  { label: 'Keyboard 1', device: { kind: 'keyboard', layout: 0 }, pad: null },
  { label: 'Keyboard 2', device: { kind: 'keyboard', layout: 1 }, pad: null },
  ...[0, 1, 2, 3].map((i) => ({ label: `Gamepad ${i + 1}`, device: { kind: 'gamepad', index: i } as Device, pad: i })),
];
const BUTTONS = TESTER_INPUT.actions.filter((a) => a.kind !== 'axis');
const AXES = TESTER_INPUT.actions.filter((a) => a.kind === 'axis');

/** A bar that fills from its center toward -1 or +1. */
function bar(label: string): { el: HTMLElement; set(v: number): void } {
  const fill = h('span', { class: 'bar-fill' });
  const text = h('span', { class: 'bar-value' });
  const el = h('div', { class: 'bar' }, h('span', { class: 'bar-label' }, label), h('span', { class: 'bar-track' }, fill), text);
  return {
    el,
    set(v) {
      fill.style.left = `${50 + Math.min(0, v) * 50}%`;
      fill.style.width = `${Math.abs(v) * 50}%`;
      text.textContent = v.toFixed(2);
    },
  };
}

export const inputTesterScreen: Screen = (root, ctx) => {
  const { settings, keyboard, gamepads } = ctx;
  const input = new Input(TESTER_INPUT, keyboard, gamepads, settings.get().bindings['tester']);
  input.setSlots(SLOTS.map((s) => [s.device]));

  const rows = SLOTS.map((s, slot) => {
    const lamps = BUTTONS.map((a) => ({ id: a.id, el: h('span', { class: 'lamp' }, a.label) }));
    const bars = AXES.map((a) => ({ id: a.id, ...bar(a.label) }));
    const el = h('section', { class: 'tester-row', 'aria-label': s.label },
      h('h3', {}, s.label),
      h('div', { class: 'lamps' }, ...lamps.map((l) => l.el)),
      h('div', { class: 'bars' }, ...bars.map((b) => b.el)),
    );
    return { slot, pad: s.pad, el, lamps, bars };
  });

  const held = h('p', { class: 'chips', 'aria-live': 'off' });
  const pads = h('div', { class: 'stack' });
  const padKey = (): string => gamepads.pads.map((p) => `${p.index}:${p.id}:${p.buttons.length}:${p.axes.length}`).join('|');
  let builtKey = '\0';
  let padViews: { index: number; btns: { el: HTMLElement; val: HTMLElement }[]; axes: ReturnType<typeof bar>[] }[] = [];

  const buildPads = (): void => {
    padViews = [];
    if (gamepads.pads.length === 0) {
      pads.replaceChildren(h('p', { class: 'help' }, 'No gamepad detected. Connect one and press any button (browsers hide pads until a button is pressed).'));
      return;
    }
    pads.replaceChildren(
      ...gamepads.pads.map((p) => {
        const btns = p.buttons.map((_, i) => {
          const val = h('small', {}, '0.00');
          return { el: h('span', { class: 'lamp pad-btn' }, PAD_BUTTON_NAMES[i] ?? String(i), val), val };
        });
        const axes = p.axes.map((_, i) => bar(`Axis ${i}`));
        padViews.push({ index: p.index, btns, axes });
        return h('section', { class: 'pad' },
          h('h3', {}, `Gamepad ${p.index + 1}`),
          h('p', { class: 'help' }, p.id, ` · standard mapping: ${p.standard ? 'yes' : 'no'}`),
          h('div', { class: 'lamps' }, ...btns.map((b) => b.el)),
          h('div', { class: 'bars' }, ...axes.map((a) => a.el)),
        );
      }),
    );
  };

  let frame = 0;
  const tick = (): void => {
    frame = requestAnimationFrame(tick);
    input.sample();
    for (const r of rows) {
      r.el.hidden = r.pad !== null && !gamepads.pads.some((p) => p.index === r.pad);
      if (r.el.hidden) continue;
      for (const l of r.lamps) {
        l.el.classList.toggle('on', input.down(l.id, r.slot));
        if (input.pressed(l.id, r.slot)) {
          l.el.classList.remove('pressed');
          void l.el.offsetWidth; // restart the pulse
          l.el.classList.add('pressed');
        }
      }
      for (const b of r.bars) b.set(input.axis(b.id, r.slot));
    }
    const codes = keyboard.heldCodes();
    held.textContent = codes.length ? codes.join('  ·  ') : 'No keys held';
    const key = padKey();
    if (key !== builtKey) {
      builtKey = key;
      buildPads();
    }
    for (const v of padViews) {
      const p = gamepads.pads.find((q) => q.index === v.index);
      if (!p) continue;
      v.btns.forEach((b, i) => {
        const val = p.buttons[i] ?? 0;
        b.el.classList.toggle('on', val > 0.5);
        b.val.textContent = val.toFixed(2);
      });
      v.axes.forEach((a, i) => a.set(p.axes[i] ?? 0));
    }
  };

  root.append(
    h('main', { class: 'screen' },
      h('a', { class: 'btn btn-back', href: '#/' }, '← Menu'),
      h('h1', {}, 'Input tester'),
      h('p', {}, 'Press keys or gamepad buttons. Lit cells are actions the games would receive.'),
      h('div', { class: 'stack' }, ...rows.map((r) => r.el)),
      h('h2', {}, 'Devices'),
      h('h3', {}, 'Keys held'),
      held,
      pads,
      h('p', {}, h('a', { class: 'btn', href: '#/controls/tester' }, 'Rebind these controls')),
    ),
  );

  ctx.nav.enabled = false;
  const unsubscribe = settings.subscribe((s) => input.setOverrides(s.bindings['tester']));
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    unsubscribe();
    ctx.nav.enabled = true;
    keyboard.capture = new Set();
  };
};
