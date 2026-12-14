/** Checkers: American rules (WCDF), hot-seat or against the computer. */

import type { GameModule } from '#engine/game.ts';
import { INPUT } from './config.ts';
import { createCheckers } from './view/game.ts';

const checkers: GameModule = {
  id: 'checkers',
  input: INPUT,
  realtime: false,
  create: createCheckers,
};

export default checkers;
