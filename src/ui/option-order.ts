// The order options are shown in. The content files list the right answer first
// most of the time, so the app mixes them. The order comes from a seed text, so the
// same seed always gives the same order (it must not change while a question is on
// screen, or after a reload). Answers are saved by option ID, never by place.

/** A small, repeatable number generator from a text (FNV-1a hash, then mulberry32). */
function randomFrom(seed: string): () => number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The same options in a repeatable mixed order. Every option is kept exactly once. */
export function orderOptions<T>(options: readonly T[], seed: string): T[] {
  const out = [...options]
  const next = randomFrom(seed)
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** The seed for a question in the daily review: it changes with the day and the round. */
export const reviewSeed = (itemId: string, day: string, round: number) => `${itemId}|${day}|round ${round}`

/** A local day as text, e.g. "2026-12-17". */
export const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
