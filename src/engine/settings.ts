/**
 * Player settings, persisted to localStorage. Games read them through the
 * host; the Settings and Controls screens write them.
 */

import type { LayoutOverrides } from './input/actions.ts';

export interface Settings {
  volume: { master: number; sfx: number; music: number };
  /** null follows the operating system's prefers-reduced-motion. */
  reducedMotion: boolean | null;
  /** Show the sim/render frame-time overlay. */
  showFrameStats: boolean;
  /** Rebinds per game id. */
  bindings: Record<string, LayoutOverrides>;
}

export const DEFAULT_SETTINGS: Settings = {
  volume: { master: 0.8, sfx: 0.8, music: 0.6 },
  reducedMotion: null,
  showFrameStats: false,
  bindings: {},
};

const STORAGE_KEY = 'rematch.settings.v1';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function clamp01(x: unknown, fallback: number): number {
  return typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : fallback;
}

/** Accepts anything (old versions, hand-edited JSON) and returns a valid Settings. */
export function sanitize(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  const v = (r.volume && typeof r.volume === 'object' ? r.volume : {}) as Partial<Settings['volume']>;
  return {
    volume: {
      master: clamp01(v.master, DEFAULT_SETTINGS.volume.master),
      sfx: clamp01(v.sfx, DEFAULT_SETTINGS.volume.sfx),
      music: clamp01(v.music, DEFAULT_SETTINGS.volume.music),
    },
    reducedMotion: typeof r.reducedMotion === 'boolean' ? r.reducedMotion : null,
    showFrameStats: r.showFrameStats === true,
    bindings: r.bindings && typeof r.bindings === 'object' ? (r.bindings as Settings['bindings']) : {},
  };
}

export class SettingsStore {
  private value: Settings;
  private readonly storage: KeyValueStorage | null;
  private readonly listeners = new Set<(s: Settings) => void>();
  private readonly systemReducedMotion: () => boolean;

  constructor(storage: KeyValueStorage | null, systemReducedMotion: () => boolean = () => false) {
    this.storage = storage;
    this.systemReducedMotion = systemReducedMotion;
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null');
    } catch {
      parsed = null; // corrupt storage: fall back to defaults rather than crash the site
    }
    this.value = sanitize(parsed);
  }

  get(): Settings {
    return this.value;
  }

  /** Effective reduced-motion flag (explicit setting, else the OS preference). */
  get reducedMotion(): boolean {
    return this.value.reducedMotion ?? this.systemReducedMotion();
  }

  update(change: (draft: Settings) => void): void {
    const draft = structuredClone(this.value);
    change(draft);
    this.value = sanitize(draft);
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.value));
    } catch {
      // Storage full or blocked (private mode): settings still apply for this visit.
    }
    for (const fn of this.listeners) fn(this.value);
  }

  subscribe(fn: (s: Settings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
