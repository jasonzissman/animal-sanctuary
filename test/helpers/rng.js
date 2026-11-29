// A small seeded rng for tests (mulberry32). `SA.missions.create({ rng })` draws one value per mission start:
// a constant rng would give every replay the same run seed, so use this for a reproducible *sequence* instead.
//   const missions = SA.missions.create({ rng: seededRng(37) });
export function seededRng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
