import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import { dayKey, orderOptions, reviewSeed } from './option-order.ts'

const bundle = loadContent(join(import.meta.dirname, '..', '..', 'content'))
const all = [...bundle.lessons.flatMap((l) => l.quiz), ...bundle.flaws]

describe('the order of options', () => {
  it('gives the same order for the same seed, every time', () => {
    for (const item of all.slice(0, 30)) {
      expect(orderOptions(item.options, item.id)).toEqual(orderOptions(item.options, item.id))
    }
  })

  it('keeps every option exactly once, and does not change the input', () => {
    for (const item of all) {
      const before = item.options.map((o) => o.id)
      const ordered = orderOptions(item.options, `${item.id}|x`)
      expect(ordered.map((o) => o.id).sort()).toEqual([...before].sort())
      expect(item.options.map((o) => o.id)).toEqual(before)
    }
    expect(orderOptions([], 'a')).toEqual([])
    expect(orderOptions(['only'], 'a')).toEqual(['only'])
  })

  it('gives different orders for different seeds', () => {
    const item = all[0]
    const orders = new Set(Array.from({ length: 20 }, (_, i) => orderOptions(item.options, `seed ${i}`).map((o) => o.id).join()))
    expect(orders.size).toBeGreaterThan(2)
  })

  it('builds review seeds from the item, the local day and the round', () => {
    expect(reviewSeed('u1-01-q1', '2026-12-17', 2)).not.toBe(reviewSeed('u1-01-q1', '2026-12-17', 3))
    expect(reviewSeed('u1-01-q1', '2026-12-17', 2)).not.toBe(reviewSeed('u1-01-q1', '2026-12-18', 2))
    expect(dayKey(new Date(2026, 11, 7, 23, 59))).toBe('2026-12-7')
  })

  it('puts the right answer in each of the three places for 25% to 42% of the real questions', () => {
    expect(all.length).toBeGreaterThan(100)
    expect(all.every((i) => i.options.length === 3)).toBe(true)
    const seeds: [string, (id: string) => string][] = [
      ['lesson', (id) => id],
      ['review 1', (id) => reviewSeed(id, '2026-12-17', 1)],
      ['review 2', (id) => reviewSeed(id, '2026-12-18', 1)],
      ['review 3', (id) => reviewSeed(id, '2026-12-17', 2)],
      ['review 4', (id) => reviewSeed(id, '2027-1-3', 5)],
    ]
    for (const [name, seed] of seeds) {
      const places = [0, 0, 0]
      for (const item of all) places[orderOptions(item.options, seed(item.id)).findIndex((o) => o.correct)]++
      for (const [place, count] of places.entries()) {
        const share = count / all.length
        expect(share, `${name}, place ${place + 1}: ${(share * 100).toFixed(1)}%`).toBeGreaterThanOrEqual(0.25)
        expect(share, `${name}, place ${place + 1}: ${(share * 100).toFixed(1)}%`).toBeLessThanOrEqual(0.42)
      }
    }
  })
})
