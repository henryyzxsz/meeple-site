/** Small seeded PRNG (mulberry32) so rounds are reproducible from a seed. */
export function hashSeed(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed: number) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function pickSeeded<T>(items: T[], seed: string): T { if (!items.length) throw new Error('nothing to pick'); return items[Math.floor(rng(hashSeed(seed))() * items.length)]; }
