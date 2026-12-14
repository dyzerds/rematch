/**
 * The per-game input system: turns keyboard and gamepad state into packed
 * per-tick frames, one per slot (local player).
 *
 * Call sample() exactly once per simulation tick; down/pressed/released/axis
 * then describe that tick. Edges compare against the previous sample, so they
 * line up with ticks, not with display frames.
 */

import {
  ANY_PAD,
  isAxisBinding,
  type Binding,
  type Device,
  type InputSpec,
  type LayoutOverrides,
  type Source,
} from './actions.ts';
import { boundKeys, resolveLayouts, type ResolvedLayouts } from './bindings.ts';
import { actionIndex, axisOf, isDown, quantizeAxis, type PackedFrame } from './frame.ts';
import type { Gamepads } from './gamepad.ts';
import type { Keyboard } from './keyboard.ts';

/** One slot: keyboard layout 0 plus every gamepad. Right for solo and hot-seat games. */
export const SOLO: Device[][] = [[{ kind: 'keyboard', layout: 0 }, { kind: 'gamepad', index: ANY_PAD }]];

export class Input {
  readonly spec: InputSpec;
  readonly keyboard: Keyboard;
  readonly gamepads: Gamepads;
  /** Bit index (button actions) or axis index (axis actions) per action id. */
  readonly index: Record<string, number>;
  layouts: ResolvedLayouts;
  private readonly kinds: Map<string, 'button' | 'axis'>;
  private slots: Device[][] = SOLO;
  private current: PackedFrame[] = [];
  private previous: PackedFrame[] = [];

  constructor(spec: InputSpec, keyboard: Keyboard, gamepads: Gamepads, overrides?: LayoutOverrides) {
    this.spec = spec;
    this.keyboard = keyboard;
    this.gamepads = gamepads;
    this.index = actionIndex(spec.actions);
    this.kinds = new Map(spec.actions.map((a) => [a.id, a.kind ?? 'button']));
    this.layouts = resolveLayouts(spec, overrides);
    this.applyCapture();
    this.reset();
  }

  setOverrides(overrides: LayoutOverrides | undefined): void {
    this.layouts = resolveLayouts(this.spec, overrides);
    this.applyCapture();
  }

  setSlots(slots: Device[][]): void {
    this.slots = slots;
    this.reset();
  }

  get slotCount(): number {
    return this.slots.length;
  }

  /** Clears all state to "nothing held". */
  reset(): void {
    this.current = this.slots.map(() => [0]);
    this.previous = this.slots.map(() => [0]);
  }

  /**
   * Reads the devices and treats whatever is held as already held, so it
   * produces no "pressed" edge. Used when a game starts or resumes: the
   * button that clicked "Resume" must not also act in the game.
   */
  swallow(): void {
    this.gamepads.poll();
    this.current = this.slots.map((devices) => this.packSlot(devices));
    this.previous = this.current;
    this.keyboard.endSample();
  }

  /** Reads all devices once. Returns the packed frames for this tick. */
  sample(): readonly PackedFrame[] {
    this.gamepads.poll();
    this.previous = this.current;
    this.current = this.slots.map((devices) => this.packSlot(devices));
    this.keyboard.endSample();
    return this.current;
  }

  frames(): readonly PackedFrame[] {
    return this.current;
  }

  down(action: string, slot = 0): boolean {
    return isDown(this.current[slot] ?? [0], this.bit(action));
  }

  pressed(action: string, slot = 0): boolean {
    const bit = this.bit(action);
    return isDown(this.current[slot] ?? [0], bit) && !isDown(this.previous[slot] ?? [0], bit);
  }

  released(action: string, slot = 0): boolean {
    const bit = this.bit(action);
    return !isDown(this.current[slot] ?? [0], bit) && isDown(this.previous[slot] ?? [0], bit);
  }

  axis(action: string, slot = 0): number {
    return axisOf(this.current[slot] ?? [0], this.axisIndex(action));
  }

  private bit(action: string): number {
    if (this.kinds.get(action) !== 'button') throw new Error(`Unknown button action "${action}"`);
    return this.index[action] as number;
  }

  private axisIndex(action: string): number {
    if (this.kinds.get(action) !== 'axis') throw new Error(`Unknown axis action "${action}"`);
    return this.index[action] as number;
  }

  private applyCapture(): void {
    this.keyboard.capture = boundKeys(this.layouts.keyboard);
  }

  private bindingFor(device: Device, action: string): Binding | undefined {
    const layout = device.kind === 'keyboard' ? this.layouts.keyboard[device.layout] : this.layouts.gamepad;
    return layout?.[action];
  }

  private sourceValue(device: Device, s: Source): number {
    if ('key' in s) return device.kind === 'keyboard' ? this.keyboard.value(s.key) : 0;
    return device.kind === 'gamepad' ? this.gamepads.value(device.index, s) : 0;
  }

  private strongest(devices: Device[], action: string, pick: (b: Binding) => Source[]): number {
    let best = 0;
    for (const d of devices) {
      const b = this.bindingFor(d, action);
      if (!b) continue;
      for (const s of pick(b)) best = Math.max(best, this.sourceValue(d, s));
    }
    return best;
  }

  private packSlot(devices: Device[]): PackedFrame {
    let mask = 0;
    const axes: number[] = [];
    for (const a of this.spec.actions) {
      if (a.kind === 'axis') {
        const neg = this.strongest(devices, a.id, (b) => (isAxisBinding(b) ? b.neg : []));
        const pos = this.strongest(devices, a.id, (b) => (isAxisBinding(b) ? b.pos : []));
        axes.push(quantizeAxis(pos - neg));
      } else {
        const v = this.strongest(devices, a.id, (b) => (isAxisBinding(b) ? [] : b));
        if (v > 0.5) mask |= 1 << (this.index[a.id] as number);
      }
    }
    return [mask >>> 0, ...axes];
  }
}
