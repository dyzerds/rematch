/**
 * Hot-seat turn order: several players share one device and take turns.
 * Players who are finished (holed out, eliminated) are skipped.
 */

export class TurnOrder<P> {
  readonly players: readonly P[];
  private i: number;
  private readonly done = new Set<number>();

  constructor(players: readonly P[], first = 0) {
    if (players.length === 0) throw new RangeError('TurnOrder needs at least one player');
    this.players = players;
    this.i = first;
  }

  get index(): number {
    return this.i;
  }

  get current(): P {
    return this.players[this.i] as P;
  }

  get allDone(): boolean {
    return this.done.size === this.players.length;
  }

  /** Marks a player as finished for this round. */
  finish(index: number = this.i): void {
    this.done.add(index);
  }

  /** Moves to the next unfinished player. Returns false when everyone is finished. */
  next(): boolean {
    for (let step = 1; step <= this.players.length; step++) {
      const j = (this.i + step) % this.players.length;
      if (!this.done.has(j)) {
        this.i = j;
        return true;
      }
    }
    return false;
  }

  /** Starts a new round with everyone active, beginning at `first`. */
  reset(first = 0): void {
    this.done.clear();
    this.i = first;
  }
}
