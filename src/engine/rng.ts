export interface DeterministicRng {
  nextUint32: () => number;
  nextInt: (maxExclusive: number) => number;
  shuffle: <T>(items: readonly T[]) => T[];
}

/**
 * Mixes match seed, round number, and step/salt into a deterministic 32-bit unsigned seed.
 */
export function deriveSeed(matchSeed: number, round: number, salt: number): number {
  let h = (matchSeed | 0) ^ Math.imul((round | 0) + 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0xc2b2ae35);
  h ^= Math.imul((salt | 0) + 0x27d4eb2d, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * Pure Mulberry32 deterministic PRNG. Never uses Math.random().
 */
export function createRng(seed: number): DeterministicRng {
  let state = seed >>> 0;

  const nextUint32 = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };

  const nextInt = (maxExclusive: number): number => {
    const bound = Math.floor(maxExclusive);
    if (bound <= 0) {
      return 0;
    }
    return nextUint32() % bound;
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = nextInt(i + 1);
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  };

  return { nextUint32, nextInt, shuffle };
}
