/**
 * The game list. The only place that knows every game; each game is loaded
 * lazily through its index.ts, so the menu downloads none of them.
 * Titles here are the player-facing names; folder ids never change.
 */

import type { GameModule } from '#engine/game.ts';

export interface GameEntry {
  id: string;
  title: string;
  tagline: string;
  players: string;
  /** Present once the game is playable from the menu. */
  load?: () => Promise<GameModule>;
}

export const GAMES: readonly GameEntry[] = [
  { id: 'checkers', title: 'Checkers', tagline: 'American rules. Jumps are mandatory.', players: '1–2 players',
    load: () => import('../games/checkers/index.ts').then((m) => m.default) },
  { id: 'chess', title: 'Chess', tagline: 'The full FIDE rules, clocks optional.', players: '1–2 players' },
  { id: 'golf', title: 'Mini Golf', tagline: 'Nine holes, one putter.', players: '1–4 players' },
  { id: 'poker', title: 'Poker Roguelike', tagline: 'Play hands, bend the rules, beat the target.', players: '1 player' },
  { id: 'rooftop', title: 'Rooftop Race', tagline: 'Last runner on screen wins.', players: '1–4 players' },
  { id: 'kart', title: 'Kart Racer', tagline: 'Drift, boost, take the cup.', players: '1–4 players' },
  { id: 'rts', title: 'Small RTS', tagline: 'Gather, build, destroy their base.', players: '1 player' },
];

export function findGame(id: string): GameEntry | undefined {
  return GAMES.find((g) => g.id === id);
}
