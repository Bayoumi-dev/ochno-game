/**
 * Seeded pseudo-random numbers (mulberry32). The RNG state is a plain number stored
 * in the game state, so a match can be serialised, replayed and debugged from its seed.
 */
export type RngState = number;

/** Returns a float in [0, 1) and the next RNG state. */
export function nextRandom(state: RngState): [number, RngState] {
  const next = (state + 0x6d2b79f5) | 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

/** Fisher–Yates shuffle into a new array. */
export function shuffle<T>(items: readonly T[], state: RngState): [T[], RngState] {
  const out = items.slice();
  let s = state;
  for (let i = out.length - 1; i > 0; i--) {
    let r: number;
    [r, s] = nextRandom(s);
    const j = Math.floor(r * (i + 1));
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return [out, s];
}

/** A stateful random function for bots and simulations, e.g. `const random = createRandom(42)`. */
export function createRandom(seed: number): () => number {
  let s: RngState = seed | 0;
  return () => {
    let r: number;
    [r, s] = nextRandom(s);
    return r;
  };
}
