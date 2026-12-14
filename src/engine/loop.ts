/**
 * Fixed-timestep game loop, after Glenn Fiedler, "Fix Your Timestep!"
 * (https://gafferongames.com/post/fix_your_timestep/).
 *
 * The simulation advances in whole ticks of exactly 1/hz seconds, however
 * fast the display refreshes. Leftover time stays in an accumulator, and
 * render() receives alpha = leftover / tick so views can interpolate between
 * the previous and current sim state. Elapsed time per frame is clamped so a
 * stalled tab cannot trigger a "spiral of death" of catch-up ticks.
 */

export interface LoopHooks {
  /** One fixed simulation tick. */
  step(): void;
  /** Draw; alpha in [0, 1) is the fraction of the next tick already elapsed. */
  render(alpha: number): void;
}

export interface LoopOptions {
  hz?: number;
  /** Longest real time (ms) credited to one frame. Default 250. */
  maxFrameMs?: number;
  now?: () => number;
  requestFrame?: (cb: (t: number) => void) => number;
  cancelFrame?: (id: number) => void;
}

/** Rolling per-frame cost samples, read by the dev overlay and the perf test. */
export class FrameStats {
  readonly sim = new Float64Array(600);
  readonly render = new Float64Array(600);
  count = 0;

  push(simMs: number, renderMs: number): void {
    const i = this.count % this.sim.length;
    this.sim[i] = simMs;
    this.render[i] = renderMs;
    this.count++;
  }

  /** Sorted per-frame totals (sim + render) of the retained window. */
  totals(): number[] {
    const n = Math.min(this.count, this.sim.length);
    const out: number[] = [];
    for (let i = 0; i < n; i++) out.push((this.sim[i] as number) + (this.render[i] as number));
    return out.sort((a, b) => a - b);
  }

  reset(): void {
    this.count = 0;
  }
}

const EPSILON_MS = 1e-3;

export class FixedLoop {
  readonly tickMs: number;
  readonly stats = new FrameStats();
  /** Ticks simulated since start. */
  ticks = 0;
  private readonly maxFrameMs: number;
  private readonly now: () => number;
  private readonly requestFrame: (cb: (t: number) => void) => number;
  private readonly cancelFrame: (id: number) => void;
  private accumulator = 0;
  private last: number | null = null;
  private frameId: number | null = null;
  private paused = false;
  private readonly hooks: LoopHooks;

  constructor(hooks: LoopHooks, options: LoopOptions = {}) {
    this.hooks = hooks;
    this.tickMs = 1000 / (options.hz ?? 60);
    this.maxFrameMs = options.maxFrameMs ?? 250;
    this.now = options.now ?? (() => performance.now());
    this.requestFrame = options.requestFrame ?? ((cb) => requestAnimationFrame(cb));
    this.cancelFrame = options.cancelFrame ?? ((id) => cancelAnimationFrame(id));
  }

  get running(): boolean {
    return this.frameId !== null;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  start(): void {
    if (this.frameId !== null) return;
    this.last = null;
    const frame = (t: number): void => {
      this.frameId = this.requestFrame(frame);
      this.advance(t);
    };
    this.frameId = this.requestFrame(frame);
  }

  stop(): void {
    if (this.frameId !== null) this.cancelFrame(this.frameId);
    this.frameId = null;
  }

  /** Paused loops keep rendering (overlays stay live) but never tick. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    this.last = null; // resume without crediting the paused time
  }

  /**
   * Advances the loop to time `nowMs` and renders once. Called by the frame
   * callback; tests call it directly with a synthetic clock.
   */
  advance(nowMs: number): void {
    const t0 = this.now();
    if (this.last === null || this.paused) {
      this.last = nowMs;
    } else {
      this.accumulator += Math.min(Math.max(nowMs - this.last, 0), this.maxFrameMs);
      this.last = nowMs;
      // The epsilon absorbs float error, so a display running at exactly the
      // tick rate gets one tick per frame instead of alternating 0 and 2.
      while (this.accumulator >= this.tickMs - EPSILON_MS) {
        this.hooks.step();
        this.ticks++;
        this.accumulator = Math.max(this.accumulator - this.tickMs, 0);
      }
    }
    const t1 = this.now();
    this.hooks.render(this.paused ? 0 : this.accumulator / this.tickMs);
    this.stats.push(t1 - t0, this.now() - t1);
  }
}
