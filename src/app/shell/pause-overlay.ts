/** The pause dialog shared by every game. */

import type { AppContext } from '../context.ts';
import { h } from '../dom.ts';
import { controlsScreen } from '../screens/controls.ts';
import { settingsScreen } from '../screens/settings.ts';

export interface PauseActions {
  resume(): void;
  restart(): void;
  quit(): void;
}

export class PauseOverlay {
  readonly el: HTMLElement;
  private readonly ctx: AppContext;
  private readonly main: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly actions: PauseActions;
  private closeSub: (() => void) | null = null;

  constructor(ctx: AppContext, gameId: string, title: string, actions: PauseActions) {
    this.ctx = ctx;
    this.actions = actions;
    const button = (label: string, onclick: () => void, extra = ''): HTMLButtonElement =>
      h('button', { class: `btn ${extra}`.trim(), type: 'button', onclick }, label);

    this.main = h(
      'div',
      { class: 'pause-main' },
      h('p', { class: 'eyebrow' }, title),
      h('h2', { id: 'pause-title' }, 'Paused'),
      h(
        'div',
        { class: 'stack' },
        button('Resume', () => actions.resume(), 'btn-primary'),
        button('Restart', () => actions.restart()),
        button('Controls', () => this.openSub('Controls', (root) => controlsScreen(root, ctx, { id: gameId, embedded: true }))),
        button('Settings', () => this.openSub('Settings', (root) => settingsScreen(root, ctx, { embedded: true }))),
        button('Quit to menu', () => actions.quit()),
      ),
    );
    this.sub = h('div', { class: 'pause-sub', hidden: true });
    this.el = h(
      'div',
      { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pause-title', hidden: true },
      h('div', { class: 'panel' }, this.main, this.sub),
    );
  }

  setOpen(open: boolean): void {
    this.el.hidden = !open;
    if (open) {
      this.showMain();
      this.ctx.nav.scope = this.el;
      this.ctx.nav.onBack = () => this.back();
      this.main.querySelector<HTMLElement>('.btn-primary')?.focus();
    } else {
      this.closeSubPanel();
      (document.activeElement as HTMLElement | null)?.blur();
    }
  }

  /** Esc / gamepad B: leave a sub-panel, else resume. */
  back(): void {
    if (this.closeSub) this.showMain();
    else this.actions.resume();
  }

  dispose(): void {
    this.closeSubPanel();
    this.el.remove();
  }

  private openSub(label: string, mount: (root: HTMLElement) => () => void): void {
    this.closeSubPanel();
    const body = h('div', { class: 'pause-sub-body' });
    this.sub.replaceChildren(
      h('button', { class: 'btn btn-back', type: 'button', onclick: () => this.showMain() }, `← ${label}`),
      body,
    );
    this.closeSub = mount(body);
    this.main.hidden = true;
    this.sub.hidden = false;
    this.sub.querySelector<HTMLElement>('.btn-back')?.focus();
  }

  private closeSubPanel(): void {
    this.closeSub?.();
    this.closeSub = null;
    this.sub.replaceChildren();
    this.sub.hidden = true;
  }

  private showMain(): void {
    this.closeSubPanel();
    this.main.hidden = false;
    this.main.querySelector<HTMLElement>('.btn-primary')?.focus();
  }
}
