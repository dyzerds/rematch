/**
 * 64-bit incremental state hash (two 32-bit lanes, cyrb53-style mixing).
 *
 * Used to prove determinism: two runs that feed the same values in the same
 * order produce the same digest. Floats are hashed by their exact IEEE-754
 * bits, so -0 and 0 differ and any rounding drift shows up.
 */

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);

export class Hasher {
  private h1 = 0xdeadbeef;
  private h2 = 0x41c6ce57;

  u32(x: number): this {
    this.h1 = Math.imul(this.h1 ^ x, 2654435761);
    this.h2 = Math.imul(this.h2 ^ x, 1597334677);
    return this;
  }

  /** Any safe integer or int32/uint32. Non-integers are rejected: use f64. */
  int(x: number): this {
    if (!Number.isInteger(x)) throw new TypeError(`Hasher.int: ${x} is not an integer`);
    const lo = x >>> 0;
    const hi = Math.floor(x / 4294967296) >>> 0;
    return this.u32(lo).u32(hi);
  }

  f64(x: number): this {
    f64[0] = x;
    return this.u32(u32[0] as number).u32(u32[1] as number);
  }

  bool(b: boolean): this {
    return this.u32(b ? 1 : 0);
  }

  str(s: string): this {
    this.u32(s.length);
    for (let i = 0; i < s.length; i++) this.u32(s.charCodeAt(i));
    return this;
  }

  ints(xs: ArrayLike<number>): this {
    this.u32(xs.length);
    for (let i = 0; i < xs.length; i++) this.int(xs[i] as number);
    return this;
  }

  /** 16 hex digits. Does not reset the hasher. */
  digest(): string {
    let h1 = this.h1;
    let h2 = this.h2;
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
    h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
    h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }
}
