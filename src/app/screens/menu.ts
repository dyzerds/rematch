/** Home screen: the game grid plus links to settings, controls and the input tester. */

import type { Screen } from '../context.ts';
import { h } from '../dom.ts';
import { GAMES } from '../registry.ts';

// Static, trusted markup. Classes a/k/p = accent / ink / paper fills (see components.css).
const EMBLEMS: Record<string, string> = {
  checkers:
    '<rect class="k" x="6" y="6" width="52" height="52"/><rect class="p" x="6" y="6" width="26" height="26"/><rect class="p" x="32" y="32" width="26" height="26"/><circle class="a" cx="45" cy="19" r="9"/><circle class="p" cx="19" cy="45" r="9"/>',
  chess:
    '<rect class="k" x="12" y="50" width="40" height="8"/><rect class="a" x="18" y="22" width="28" height="28"/><rect class="k" x="12" y="8" width="8" height="14"/><rect class="k" x="28" y="8" width="8" height="14"/><rect class="k" x="44" y="8" width="8" height="14"/><rect class="k" x="12" y="18" width="40" height="6"/><rect class="p" x="28" y="34" width="8" height="16"/>',
  golf:
    '<rect class="k" x="40" y="8" width="3" height="40"/><polygon class="a" points="43,8 58,15 43,22"/><rect class="k" x="6" y="48" width="52" height="8"/><circle class="p" cx="22" cy="42" r="8"/><circle class="k" cx="22" cy="42" r="8" fill="none" stroke-width="3"/>',
  poker:
    '<rect class="k" x="10" y="14" width="30" height="42" transform="rotate(-14 25 35)"/><rect class="p" x="13" y="17" width="24" height="36" transform="rotate(-14 25 35)"/><rect class="k" x="24" y="10" width="30" height="42" transform="rotate(10 39 31)"/><rect class="a" x="27" y="13" width="24" height="36" transform="rotate(10 39 31)"/><circle class="p" cx="39" cy="31" r="6"/>',
  rooftop:
    '<rect class="k" x="4" y="42" width="16" height="18"/><rect class="k" x="22" y="34" width="14" height="26"/><rect class="k" x="38" y="26" width="12" height="34"/><rect class="k" x="52" y="38" width="10" height="22"/><path class="trail" d="M10 36 Q27 4 44 20"/><circle class="a" cx="10" cy="34" r="5"/>',
  kart:
    '<rect class="a" x="14" y="24" width="38" height="16"/><rect class="k" x="26" y="16" width="14" height="10"/><circle class="k" cx="20" cy="44" r="9"/><circle class="p" cx="20" cy="44" r="3"/><circle class="k" cx="46" cy="44" r="9"/><circle class="p" cx="46" cy="44" r="3"/><polygon class="k" points="2,20 8,26 2,32 2,28 5,26 2,24"/><polygon class="k" points="2,34 8,40 2,46 2,42 5,40 2,38"/>',
  rts:
    '<polygon class="a" points="32,6 44,14 44,28 32,36 20,28 20,14"/><polygon class="k" points="14,34 26,34 20,46"/><polygon class="k" points="38,34 50,34 44,46"/><polygon class="p" points="26,50 38,50 32,60"/><circle class="p" cx="32" cy="21" r="4"/>',
};

export const LOGO =
  '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect class="logo-red" x="4" y="10" width="28" height="28"/><circle class="logo-blue" cx="32" cy="28" r="14"/></svg>';

function emblem(id: string): HTMLElement {
  const el = h('span', { class: 'emblem', 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 64 64" focusable="false">${EMBLEMS[id] ?? ''}</svg>`;
  return el;
}

export const menuScreen: Screen = (root, ctx) => {
  const status = h('p', { class: 'menu-status', role: 'status', 'aria-live': 'polite' });
  const logo = h('span', { class: 'logo' });
  logo.innerHTML = LOGO;

  const cards = GAMES.map((g) => {
    const ready = Boolean(g.load);
    const card = h(
      'button',
      {
        class: 'game-card',
        type: 'button',
        'data-game': g.id,
        'aria-disabled': ready ? null : 'true',
        onclick: () => {
          if (ready) ctx.go(`#/play/${g.id}`);
          else status.textContent = `${g.title} is in progress.`;
        },
      },
      h('span', { class: 'card-art' }, emblem(g.id)),
      h('span', { class: 'card-body' },
        h('span', { class: 'card-title' }, g.title),
        h('span', { class: 'card-tagline' }, g.tagline),
        h('span', { class: 'card-meta' }, g.players, ready ? null : h('span', { class: 'badge' }, 'In progress')),
      ),
    );
    return card;
  });

  root.append(
    h('main', { class: 'screen menu' },
      h('header', {}, logo, h('div', {}, h('h1', {}, 'Rematch'), h('p', { class: 'tagline' }, 'Seven original games. One more round.'))),
      h('ul', { class: 'game-grid' }, ...cards.map((c) => h('li', {}, c))),
      status,
      h('nav', { class: 'menu-links', 'aria-label': 'More' },
        h('a', { class: 'btn', href: '#/settings' }, 'Settings'),
        h('a', { class: 'btn', href: '#/controls' }, 'Controls'),
        h('a', { class: 'btn', href: '#/input' }, 'Input tester'),
      ),
    ),
  );

  (cards.find((_, i) => GAMES[i]?.load) ?? cards[0])?.focus();
  return () => {};
};
