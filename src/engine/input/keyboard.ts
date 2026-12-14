/**
 * Keyboard state with tap latching: a key pressed and released between two
 * ticks still reads as held for one tick, so no tap is lost at 60 Hz.
 */

export interface KeyEventTarget {
  addEventListener(type: 'keydown' | 'keyup' | 'blur', fn: (e: Event) => void): void;
  removeEventListener(type: 'keydown' | 'keyup' | 'blur', fn: (e: Event) => void): void;
}

function isTextField(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

export class Keyboard {
  /** Codes whose default browser action (scrolling, etc.) is suppressed. */
  capture: ReadonlySet<string> = new Set();
  /** False while menus are open (e.g. paused), so Enter and Space reach focused buttons. */
  capturing = true;
  private readonly held = new Set<string>();
  private readonly latched = new Set<string>();
  private target: KeyEventTarget | null = null;

  private readonly onDown = (e: Event): void => {
    const k = e as KeyboardEvent;
    if (isTextField(k.target)) return;
    if (this.capturing && this.capture.has(k.code)) k.preventDefault();
    if (k.repeat) return;
    this.held.add(k.code);
    this.latched.add(k.code);
  };

  private readonly onUp = (e: Event): void => {
    const k = e as KeyboardEvent;
    if (this.capturing && this.capture.has(k.code)) k.preventDefault();
    this.held.delete(k.code);
  };

  /** Losing focus would otherwise leave keys stuck down. */
  private readonly onBlur = (): void => {
    this.held.clear();
  };

  attach(target: KeyEventTarget): void {
    this.detach();
    this.target = target;
    target.addEventListener('keydown', this.onDown);
    target.addEventListener('keyup', this.onUp);
    target.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    if (!this.target) return;
    this.target.removeEventListener('keydown', this.onDown);
    this.target.removeEventListener('keyup', this.onUp);
    this.target.removeEventListener('blur', this.onBlur);
    this.target = null;
    this.held.clear();
    this.latched.clear();
  }

  /** 1 if held now or tapped since the last sample, else 0. */
  value(code: string): number {
    return this.held.has(code) || this.latched.has(code) ? 1 : 0;
  }

  /** Call once after every tick's sample. */
  endSample(): void {
    this.latched.clear();
  }

  /** Test hook: simulate events without a DOM. */
  press(code: string): void {
    this.held.add(code);
    this.latched.add(code);
  }

  release(code: string): void {
    this.held.delete(code);
  }

  /** Codes held right now (for the input tester). */
  heldCodes(): string[] {
    return [...this.held];
  }
}
