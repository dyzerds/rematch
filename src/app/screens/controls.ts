/** Shows and rebinds each game's controls. Used as a page and inside the pause dialog. */

import { isAxisBinding, type Binding, type InputSpec, type Layout, type Source } from '#engine/input/actions.ts';
import { findConflicts, resolveLayouts, sourceLabel } from '#engine/input/bindings.ts';
import type { Screen } from '../context.ts';
import { h } from '../dom.ts';
import { GAMES } from '../registry.ts';
import { TESTER_INPUT } from './input-tester.ts';

interface Entry {
  id: string;
  title: string;
  spec?: InputSpec;
}

const CAPTURE_MS = 8000;
const PAD_RESERVED_BUTTON = 9;

/** Which table a row belongs to: keyboard layout index, or the gamepad. */
type Target = { kind: 'keyboard'; layout: number } | { kind: 'gamepad' };

interface Row {
  action: string;
  label: string;
  half: 'neg' | 'pos' | null;
}

function rowsOf(spec: InputSpec): Row[] {
  return spec.actions.flatMap((a): Row[] =>
    a.kind === 'axis'
      ? [{ action: a.id, label: `${a.label} −`, half: 'neg' }, { action: a.id, label: `${a.label} +`, half: 'pos' }]
      : [{ action: a.id, label: a.label, half: null }],
  );
}

function sourcesFor(b: Binding | undefined, half: Row['half']): Source[] {
  if (!b) return [];
  if (!isAxisBinding(b)) return b;
  return half ? b[half] : [...b.neg, ...b.pos];
}

export const controlsScreen: Screen<{ id: string | null; embedded: boolean }> = (root, ctx, arg) => {
  const entries: Entry[] = [{ id: 'tester', title: 'Input tester', spec: TESTER_INPUT }];
  for (const g of GAMES) if (g.load) entries.push({ id: g.id, title: g.title });
  let selected = entries.find((e) => e.id === arg.id) ?? entries[0] as Entry;
  let disposed = false;
  let endCapture: (() => void) | null = null;
  let pendingFocus: string | null = null;

  const content = h('div', { class: 'stack' });
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Controls for' });

  async function ensureSpec(e: Entry): Promise<InputSpec | null> {
    if (e.spec) return e.spec;
    const entry = GAMES.find((g) => g.id === e.id);
    try {
      const mod = await entry?.load?.();
      if (mod) e.spec = mod.input;
    } catch (err) {
      console.warn('Controls: game failed to load', err);
    }
    return e.spec ?? null;
  }

  function startCapture(e: Entry, spec: InputSpec, target: Target, row: Row, key: string): void {
    endCapture?.();
    const isPad = target.kind === 'gamepad';
    const prompt = h('p', { class: 'capture', role: 'status', 'aria-live': 'assertive' },
      isPad ? 'Press a button or move a stick… (Esc to cancel)' : 'Press a key… (Esc to cancel)');
    content.prepend(prompt);
    ctx.nav.enabled = false;
    let frame = 0;
    let timer = 0;
    let done = false;

    const finish = (source: Source | null): void => {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', onKey, true);
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      prompt.remove();
      ctx.nav.enabled = true;
      endCapture = null;
      pendingFocus = key;
      if (source) save(e, spec, target, row, source);
      else render(); // restores focus to the Change button
    };
    const onKey = (ev: KeyboardEvent): void => {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (ev.repeat) return;
      if (ev.code === 'Escape') finish(null);
      else if (!isPad) finish({ key: ev.code });
    };
    window.addEventListener('keydown', onKey, true);
    timer = window.setTimeout(() => finish(null), CAPTURE_MS);

    if (isPad) {
      let armed = false; // wait for the press that opened capture to be released
      const poll = (): void => {
        frame = requestAnimationFrame(poll);
        ctx.gamepads.poll();
        const quiet = ctx.gamepads.pads.every((p) => p.buttons.every((b) => b <= 0.5) && p.axes.every((a) => Math.abs(a) <= 0.6));
        if (!armed) {
          armed = quiet;
          return;
        }
        const hit = ctx.gamepads.firstActive(0.6);
        if (!hit || ('button' in hit.source && hit.source.button === PAD_RESERVED_BUTTON)) return;
        finish(hit.source);
      };
      frame = requestAnimationFrame(poll);
    }
    endCapture = () => finish(null);
  }

  function save(e: Entry, spec: InputSpec, target: Target, row: Row, source: Source): void {
    const resolved = resolveLayouts(spec, ctx.settings.get().bindings[e.id]);
    const layout = target.kind === 'gamepad' ? resolved.gamepad : (resolved.keyboard[target.layout] as Layout);
    const current = layout[row.action];
    const binding: Binding =
      row.half && current && isAxisBinding(current)
        ? { neg: row.half === 'neg' ? [source] : current.neg, pos: row.half === 'pos' ? [source] : current.pos }
        : [source];
    ctx.settings.update((s) => {
      const o = (s.bindings[e.id] ??= {});
      if (target.kind === 'keyboard') {
        o.keyboard ??= [];
        o.keyboard[target.layout] = { ...(o.keyboard[target.layout] ?? {}), [row.action]: binding };
      } else {
        o.gamepad = { ...(o.gamepad ?? {}), [row.action]: binding };
      }
    });
  }

  function table(e: Entry, spec: InputSpec, caption: string, layout: Layout, target: Target): HTMLElement {
    const conflicts = findConflicts(layout);
    const body = rowsOf(spec).map((row) => {
      const sources = sourcesFor(layout[row.action], row.half);
      const others = new Set<string>();
      for (const s of sources) {
        for (const [id, actions] of conflicts) {
          if (id === sourceKey(s)) actions.filter((a) => a !== row.action).forEach((a) => others.add(a));
        }
      }
      const names = [...others].map((a) => spec.actions.find((d) => d.id === a)?.label ?? a);
      const key = `${target.kind === 'keyboard' ? `k${target.layout}` : 'g'}:${row.action}:${row.half ?? ''}`;
      const change = h('button', {
        class: 'btn btn-small', type: 'button', 'data-key': key,
        'aria-label': `Change ${row.label} (${caption})`,
        onclick: () => startCapture(e, spec, target, row, key),
      }, 'Change');
      return h('tr', {},
        h('th', { scope: 'row' }, row.label),
        h('td', {},
          h('span', { class: 'chips' },
            ...(sources.length ? sources.map((s) => h('kbd', { class: 'binding-chip' }, sourceLabel(s))) : [h('span', { class: 'binding-chip empty' }, '—')])),
          names.length ? h('p', { class: 'conflict', role: 'status' }, `Also bound to: ${names.join(', ')}`) : null,
        ),
        h('td', {}, change),
      );
    });
    return h('section', { class: 'bindings' },
      h('h3', {}, caption),
      h('table', { class: 'binding-table' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Action'), h('th', { scope: 'col' }, 'Bound to'), h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, 'Change')))),
        h('tbody', {}, ...body)),
    );
  }

  function sourceKey(s: Source): string {
    return 'key' in s ? `k:${s.key}` : 'button' in s ? `b:${s.button}` : `a:${s.axis}${s.dir > 0 ? '+' : '-'}`;
  }

  let renderToken = 0;
  async function render(): Promise<void> {
    const token = ++renderToken;
    const e = selected;
    if (!e.spec) content.replaceChildren(h('p', { class: 'loading', role: 'status' }, 'Loading…'));
    const spec = await ensureSpec(e);
    if (disposed || token !== renderToken) return;
    if (!spec) {
      content.replaceChildren(h('p', { role: 'alert' }, `Could not load ${e.title}'s controls.`));
      return;
    }
    const layouts = resolveLayouts(spec, ctx.settings.get().bindings[e.id]);
    const tables = layouts.keyboard.map((l, i) => table(e, spec, `Keyboard — Player ${i + 1}`, l, { kind: 'keyboard', layout: i }));
    tables.push(table(e, spec, 'Gamepad', layouts.gamepad, { kind: 'gamepad' }));
    content.replaceChildren(
      ...tables,
      h('button', {
        class: 'btn', type: 'button',
        onclick: () => ctx.settings.update((s) => void delete s.bindings[e.id]),
      }, `Reset ${e.title} to defaults`),
    );
    if (pendingFocus) {
      content.querySelector<HTMLElement>(`[data-key="${pendingFocus}"]`)?.focus();
      pendingFocus = null;
    }
  }

  function renderTabs(): void {
    tabs.replaceChildren(
      ...entries.map((e) =>
        h('button', {
          class: 'btn', type: 'button', 'aria-pressed': String(e === selected),
          onclick: () => {
            endCapture?.();
            selected = e;
            renderTabs();
            void render();
          },
        }, e.title)),
    );
  }

  if (arg.embedded) {
    root.append(h('div', { class: 'stack controls-body' }, content));
  } else {
    renderTabs();
    root.append(h('main', { class: 'screen' }, h('a', { class: 'btn btn-back', href: '#/' }, '← Menu'), h('h1', {}, 'Controls'), tabs, content));
  }

  // Bindings changed (here or elsewhere): redraw tables unless a capture is in progress.
  const unsubscribe = ctx.settings.subscribe(() => void render());
  void render();
  return () => {
    disposed = true;
    endCapture?.();
    unsubscribe();
  };
};
