import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import type { Answerable } from '../content/types.ts'
import { emptyProgress, indexItems, recordAnswer, type Progress, type SavedAnswer } from '../progress/model.ts'
import { progressReport } from '../progress/report.ts'
import { firstTry, firstTryLine } from './first-try.ts'

const bundle = loadContent(join(import.meta.dirname, '..', '..', 'content'))
const items = indexItems(bundle)
const mixed = bundle.flaws.filter((f) => f.lesson === 'u6-01' && !f.retired)
const ids = mixed.map((f) => f.id)

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0)
const at = (minutes: number) => new Date(T0 + minutes * 60_000)
const pick = (item: Answerable, ok: boolean, when: Date) => recordAnswer(item, item.options.find((o) => (o.correct === true) === ok)!.id, 'r1', when)
const withAnswers = (answers: SavedAnswer[]): Progress => ({ ...emptyProgress(), answers })

describe('First try', () => {
  it('has twelve mixed arguments to count', () => {
    expect(ids).toHaveLength(12)
  })

  it('says nothing until every mixed argument has a current answer', () => {
    expect(firstTry(emptyProgress(), items, ids)).toBeUndefined()
    const eleven = mixed.slice(0, 11).map((f, i) => pick(f, true, at(i)))
    expect(firstTry(withAnswers(eleven), items, ids)).toBeUndefined()
    expect(firstTry(withAnswers([...eleven, pick(mixed[11], true, at(20))]), items, ids)).toEqual({ right: 12, total: 12 })
  })

  it('says nothing when there is nothing to count', () => {
    expect(firstTry(emptyProgress(), items, [])).toBeUndefined()
  })

  it('counts the right answers: 9 of 12 when nine were right', () => {
    const answers = mixed.map((f, i) => pick(f, i < 9, at(i)))
    expect(firstTry(withAnswers(answers), items, ids)).toEqual({ right: 9, total: 12 })
  })

  it('counts from the oldest current answer, so a retry never changes it', () => {
    const first = mixed.map((f, i) => pick(f, false, at(i)))
    const retries = mixed.map((f, i) => pick(f, true, at(100 + i)))
    expect(firstTry(withAnswers([...first, ...retries]), items, ids)).toEqual({ right: 0, total: 12 })
    // Also when the records are in the other order.
    expect(firstTry(withAnswers([...retries, ...first]), items, ids)).toEqual({ right: 0, total: 12 })
    // A first answer that was right stays right after a wrong retry.
    const right = mixed.map((f, i) => pick(f, true, at(i)))
    const wrong = mixed.map((f, i) => pick(f, false, at(100 + i)))
    expect(firstTry(withAnswers([...right, ...wrong]), items, ids)).toEqual({ right: 12, total: 12 })
  })

  it('ignores answers to an earlier version of an item and counts the oldest current one', () => {
    const newer = new Map(items)
    const changed = { ...mixed[0], version: 2 } as Answerable
    newer.set(changed.id, changed)
    const oldAnswer = pick(mixed[0], true, at(0)) // version 1: now outdated
    const rest = mixed.slice(1).map((f, i) => pick(f, true, at(1 + i)))
    // Only the outdated answer to the first item: not all answered yet.
    expect(firstTry(withAnswers([oldAnswer, ...rest]), newer, ids)).toBeUndefined()
    // After answering version 2 (wrong) and then retrying (right), the first current answer counts.
    const v2wrong = pick(changed, false, at(50))
    const v2right = pick(changed, true, at(60))
    expect(firstTry(withAnswers([oldAnswer, ...rest, v2wrong, v2right]), newer, ids)).toEqual({ right: 11, total: 12 })
  })

  it('ignores answers to items that are not in the list, and to retired or unknown items', () => {
    const all = mixed.map((f, i) => pick(f, true, at(i)))
    const other = bundle.flaws.find((f) => f.lesson !== 'u6-01')!
    const stray = pick(other, false, at(0))
    expect(firstTry(withAnswers([...all, stray]), items, ids)).toEqual({ right: 12, total: 12 })
    const retiredItems = new Map(items)
    retiredItems.set(ids[0], { ...mixed[0], retired: true })
    expect(firstTry(withAnswers(all), retiredItems, ids)).toBeUndefined()
    const unknown = { ...all[0], item: 'f-u6-999' }
    expect(firstTry(withAnswers([unknown, ...all.slice(1)]), items, ids)).toBeUndefined()
  })

  it('counts a wrong answer first when two answers have the same time', () => {
    const rest = mixed.slice(1).map((f, i) => pick(f, true, at(1 + i)))
    const right = pick(mixed[0], true, at(0))
    const wrong = pick(mixed[0], false, at(0))
    expect(firstTry(withAnswers([right, wrong, ...rest]), items, ids)).toEqual({ right: 11, total: 12 })
    expect(firstTry(withAnswers([wrong, right, ...rest]), items, ids)).toEqual({ right: 11, total: 12 })
  })

  it('uses plain words: no grade, no praise, no blame', () => {
    expect(firstTryLine({ right: 9, total: 12 })).toBe('First try: 9 of 12 right.')
    expect(firstTryLine({ right: 0, total: 12 })).toBe('First try: 0 of 12 right.')
    expect(firstTryLine({ right: 12, total: 12 })).toBe('First try: 12 of 12 right.')
  })
})

describe('the exported report of the final review', () => {
  it('uses the heading "Mixed arguments" for the review and "Spot the flaw" for other lessons', () => {
    const other = bundle.flaws.find((f) => f.lesson !== 'u6-01' && !f.retired)!
    const answers = [pick(mixed[0], true, at(0)), pick(other, true, at(1))]
    const report = progressReport(withAnswers(answers), bundle, at(5))
    const part = (title: string) => report.split(/^## /m).find((x) => x.startsWith(`${title}\n`))!
    const review = part('Final review')
    expect(review).toContain('### Mixed arguments')
    expect(review).not.toContain('### Spot the flaw')
    const lesson = bundle.lessons.find((l) => l.id === other.lesson)!
    expect(part(lesson.title)).toContain('### Spot the flaw')
  })
})
