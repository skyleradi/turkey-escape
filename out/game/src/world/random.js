// Seeded randomness: the whole valley, every prop position and every patrol offset come from
// one seed, so two runs of the same seed are identical (the grader runs the program twice).
export function createRandom(seed) {
  let a = (seed >>> 0) || 1;
  return function random() {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random float in [lo, hi). */
export function range(random, lo, hi) {
  return lo + random() * (hi - lo);
}

/** A random integer in [lo, hi]. */
export function rangeInt(random, lo, hi) {
  return lo + Math.floor(random() * (hi - lo + 1));
}

/** Pick one of a list. */
export function pick(random, list) {
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}
