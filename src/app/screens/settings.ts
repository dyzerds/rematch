/** Volume, motion, frame stats and controls reset. Used as a page and inside the pause dialog. */

import type { Screen } from '../context.ts';
import { h } from '../dom.ts';

export const settingsScreen: Screen<{ embedded: boolean }> = (root, ctx, arg) => {
  const { settings, audio } = ctx;
  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const uid = arg.embedded ? 'pause-' : '';
  const refreshers: (() => void)[] = [];

  const slider = (id: string, label: string, get: () => number, set: (v: number) => void): HTMLElement => {
    const readout = h('output', { for: id });
    const input = h('input', { type: 'range', id: uid + id, min: 0, max: 100, step: 5 });
    const refresh = (): void => {
      const pct = Math.round(get() * 100);
      input.value = String(pct);
      readout.textContent = `${pct}%`;
    };
    input.addEventListener('input', () => {
      set(Number(input.value) / 100);
      readout.textContent = `${input.value}%`;
    });
    input.addEventListener('change', () => audio.play({ wave: 'sine', freq: 660, duration: 0.08, gain: 0.25 }));
    refreshers.push(refresh);
    refresh();
    return h('div', { class: 'field' }, h('label', { for: uid + id }, label), input, readout);
  };

  const sysNote = h('span', {});
  const radio = (value: string, label: string, extra?: HTMLElement): HTMLElement => {
    const input = h('input', { type: 'radio', name: `${uid}motion`, value });
    input.addEventListener('change', () => {
      settings.update((s) => {
        s.reducedMotion = value === 'system' ? null : value === 'reduced';
      });
    });
    refreshers.push(() => {
      const cur = settings.get().reducedMotion;
      input.checked = (cur === null ? 'system' : cur ? 'reduced' : 'full') === value;
    });
    return h('label', { class: 'choice' }, input, label, extra);
  };
  const refreshSys = (): void => {
    sysNote.textContent = ` (currently ${reducedQuery.matches ? 'on' : 'off'})`;
  };
  refreshSys();

  const stats = h('input', { type: 'checkbox', id: `${uid}stats` });
  stats.addEventListener('change', () => settings.update((s) => void (s.showFrameStats = stats.checked)));
  refreshers.push(() => void (stats.checked = settings.get().showFrameStats));

  const resetStatus = h('p', { class: 'form-status', role: 'status', 'aria-live': 'polite' });
  const resetLabel = 'Reset all controls to defaults';
  let armed = 0;
  const reset = h('button', { class: 'btn', type: 'button' }, resetLabel);
  const disarm = (): void => {
    clearTimeout(armed);
    armed = 0;
    reset.textContent = resetLabel;
  };
  reset.addEventListener('click', () => {
    if (!armed) {
      reset.textContent = "Click again to reset every game's controls";
      armed = window.setTimeout(disarm, 4000);
      return;
    }
    disarm();
    settings.update((s) => void (s.bindings = {}));
    resetStatus.textContent = 'All controls are back to their defaults.';
  });

  const body = h('div', { class: 'stack settings-body' },
    slider('master', 'Master volume', () => settings.get().volume.master, (v) => settings.update((s) => void (s.volume.master = v))),
    slider('sfx', 'Effects volume', () => settings.get().volume.sfx, (v) => settings.update((s) => void (s.volume.sfx = v))),
    h('fieldset', { class: 'fieldset' },
      h('legend', {}, 'Motion'),
      radio('system', 'System', sysNote),
      radio('reduced', 'Reduced'),
      radio('full', 'Full'),
      h('p', { class: 'help' }, 'Reduced turns off screen shake, flashes and camera punches.'),
    ),
    h('label', { class: 'choice', for: `${uid}stats` }, stats, 'Show frame times'),
    h('div', { class: 'stack' }, reset, resetStatus),
  );

  if (arg.embedded) root.append(body);
  else root.append(h('main', { class: 'screen narrow' }, h('a', { class: 'btn btn-back', href: '#/' }, '← Menu'), h('h1', {}, 'Settings'), body));

  const refreshAll = (): void => refreshers.forEach((r) => r());
  refreshAll();
  const unsubscribe = settings.subscribe(refreshAll);
  reducedQuery.addEventListener('change', refreshSys);
  return () => {
    unsubscribe();
    reducedQuery.removeEventListener('change', refreshSys);
    disarm();
  };
};
