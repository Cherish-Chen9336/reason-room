import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import { indexItems, recordAnswer, type Progress, type SavedAnswer } from './model.ts'
import { addDays, comesBack, daysBetween, dueNow, nextDueDay, pickRound, reviewStates, ROUND_SIZE, startOfDay, type ReviewState } from './review.ts'

const bundle = loadContent(join(import.meta.dirname, '..', '..', 'content'))
const items = indexItems(bundle)
const quiz = bundle.lessons[0].quiz
const q = quiz[0]

/** Local clock time: month is 1 to 12. */
const local = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min)
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)

const ans = (when: Date, ok = true, item = q): SavedAnswer =>
  recordAnswer(item, item.options.find((o) => !!o.correct === ok)!.id, 'r1', when)
const progressOf = (...answers: SavedAnswer[]): Progress => ({ progress_format: 1, answers, writing: [] })
const stateOf = (answers: SavedAnswer[], now: Date, id = q.id) => reviewStates(progressOf(...answers), items, now).get(id)

const ZONES = ['America/New_York', 'Europe/London', 'Australia/Sydney']
const originalTZ = process.env.TZ
afterAll(() => {
  if (originalTZ === undefined) delete process.env.TZ
  else process.env.TZ = originalTZ
})

describe.each(ZONES)('the review schedule, in time zone %s', (zone) => {
  beforeAll(() => {
    process.env.TZ = zone
  })

  it('has a clock change in this zone, so the tests below mean something', () => {
    const offsets = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((m) => new Date(2026, m, 15, 12).getTimezoneOffset()))
    expect(offsets.size).toBeGreaterThan(1)
  })

  it('brings a question back the next local day after the first answer, right or wrong', () => {
    for (const ok of [true, false]) {
      const a = ans(local(2026, 5, 10, 22, 30), ok)
      expect(stateOf([a], local(2026, 5, 10, 23, 59))?.due).toEqual(day(2026, 5, 11))
      expect(dueNow(reviewStates(progressOf(a), items, local(2026, 5, 10, 23, 59)), local(2026, 5, 10, 23, 59))).toHaveLength(0)
      // an evening answer is due the next morning
      const morning = local(2026, 5, 11, 7)
      expect(dueNow(reviewStates(progressOf(a), items, morning), morning).map((s) => s.item)).toEqual([q.id])
    }
  })

  it('moves a right answer on the due day to the next step, counted from that day', () => {
    const first = ans(local(2026, 5, 10))
    expect(stateOf([first, ans(local(2026, 5, 11, 8))], local(2026, 5, 11, 9))?.due).toEqual(day(2026, 5, 14))
  })

  it('counts from the day of a late right answer', () => {
    const first = ans(local(2026, 5, 10))
    expect(stateOf([first, ans(local(2026, 5, 20, 8))], local(2026, 5, 20, 9))?.due).toEqual(day(2026, 5, 23))
  })

  it('ignores a right answer given before the due day (a same-day Try again)', () => {
    const first = ans(local(2026, 5, 10, 9))
    const again = ans(local(2026, 5, 10, 9, 5))
    expect(stateOf([first, again], local(2026, 5, 10, 10))?.due).toEqual(day(2026, 5, 11))
  })

  it('goes through 1, 3, 7 and 21 days and then finishes', () => {
    let t = local(2026, 1, 5, 20)
    const given = [ans(t, false)]
    const gaps = [1, 3, 7, 21]
    for (const gap of gaps.slice(1)) {
      const expectedDue = addDays(t, gap === 3 ? 1 : gap === 7 ? 3 : 7)
      expect(stateOf(given, t)?.due).toEqual(expectedDue)
      t = new Date(expectedDue.getFullYear(), expectedDue.getMonth(), expectedDue.getDate(), 8)
      given.push(ans(t))
    }
    // now at the 21-day step
    const last = addDays(t, 21)
    expect(stateOf(given, t)?.due).toEqual(last)
    const final = new Date(last.getFullYear(), last.getMonth(), last.getDate(), 8)
    given.push(ans(final))
    const done = stateOf(given, final)
    expect(done?.due).toBeNull()
    const later = addDays(final, 400)
    expect(dueNow(reviewStates(progressOf(...given), items, later), later)).toHaveLength(0)
    expect(nextDueDay(reviewStates(progressOf(...given), items, later), later)).toBeNull()
    // a right answer after finishing changes nothing
    expect(stateOf([...given, ans(addDays(final, 5))], addDays(final, 6))?.due).toBeNull()
  })

  it('sends a wrong answer back to the 1-day step, also after finishing', () => {
    const t0 = local(2026, 2, 1)
    const first = ans(t0)
    const second = ans(local(2026, 2, 2)) // step 3 days
    expect(stateOf([first, second], local(2026, 2, 2, 13))?.due).toEqual(day(2026, 2, 5))
    const slip = ans(local(2026, 2, 3, 18), false) // wrong before the due day
    expect(stateOf([first, second, slip], local(2026, 2, 3, 19))?.due).toEqual(day(2026, 2, 4))
    // after finishing
    const ladder = [ans(local(2026, 1, 1)), ans(local(2026, 1, 2)), ans(local(2026, 1, 5)), ans(local(2026, 1, 12)), ans(local(2026, 2, 2))]
    expect(stateOf(ladder, local(2026, 2, 2, 13))?.due).toBeNull()
    expect(stateOf([...ladder, ans(local(2026, 3, 1), false)], local(2026, 3, 1, 13))?.due).toEqual(day(2026, 3, 2))
  })

  it('handles month ends and leap days', () => {
    expect(stateOf([ans(local(2026, 1, 31, 21))], local(2026, 1, 31, 22))?.due).toEqual(day(2026, 2, 1))
    expect(stateOf([ans(local(2027, 2, 28, 21))], local(2027, 2, 28, 22))?.due).toEqual(day(2027, 3, 1))
    expect(stateOf([ans(local(2028, 2, 28, 21))], local(2028, 2, 28, 22))?.due).toEqual(day(2028, 2, 29))
    expect(stateOf([ans(local(2026, 12, 31, 21))], local(2026, 12, 31, 22))?.due).toEqual(day(2027, 1, 1))
    expect(stateOf([ans(local(2026, 1, 30)), ans(local(2026, 1, 31))], local(2026, 1, 31, 13))?.due).toEqual(day(2026, 2, 3))
  })

  it('counts calendar days, not 24-hour blocks, on every day of the year (clock changes)', () => {
    for (let n = 0; n < 365; n++) {
      const d = new Date(2026, 0, 1 + n, 23, 30)
      const next = new Date(2026, 0, 2 + n)
      const a = ans(d)
      expect(stateOf([a], d)?.due).toEqual(next)
      expect(stateOf([a, ans(new Date(2026, 0, 2 + n, 0, 30))], new Date(2026, 0, 2 + n, 1))?.due).toEqual(new Date(2026, 0, 5 + n))
    }
    expect(daysBetween(local(2026, 3, 7, 23), local(2026, 3, 9, 1))).toBe(2)
    expect(daysBetween(local(2026, 10, 31, 23), local(2026, 11, 2, 1))).toBe(2)
    expect(startOfDay(local(2026, 3, 8, 23, 59))).toEqual(day(2026, 3, 8))
  })

  it('ignores answers dated after now', () => {
    const now = local(2026, 5, 10)
    expect(stateOf([ans(local(2026, 5, 12))], now)).toBeUndefined()
    expect(stateOf([ans(local(2026, 5, 1)), ans(local(2026, 5, 12), false)], now)?.due).toEqual(day(2026, 5, 2))
  })

  it('leaves out outdated, retired and unknown questions', () => {
    const now = local(2026, 5, 20)
    const old = { ...ans(local(2026, 5, 1)), item_version: q.version + 1 }
    expect(stateOf([old], now)).toBeUndefined()
    // an outdated answer never changes how the current answers count
    const current = ans(local(2026, 5, 2))
    expect(stateOf([old, current], now)?.due).toEqual(day(2026, 5, 3))
    expect(stateOf([ans(local(2026, 5, 3), false), { ...old, at: local(2026, 5, 4).toISOString() }], now)?.due).toEqual(day(2026, 5, 4))
    // unknown item
    expect(reviewStates(progressOf({ ...ans(local(2026, 5, 1)), item: 'gone-q9' }), items, now).size).toBe(0)
    // retired question, and a question in a retired lesson
    const retiredQuestion = structuredClone(bundle)
    retiredQuestion.lessons[0].quiz[0].retired = true
    expect(reviewStates(progressOf(ans(local(2026, 5, 1))), indexItems(retiredQuestion), now).has(q.id)).toBe(false)
    const retiredLesson = structuredClone(bundle)
    retiredLesson.lessons[0].retired = true
    expect(reviewStates(progressOf(ans(local(2026, 5, 1))), indexItems(retiredLesson), now).has(q.id)).toBe(false)
  })

  it('gives the same result when answers arrive out of order (as after an import)', () => {
    const list = [ans(local(2026, 3, 1), false), ans(local(2026, 3, 2)), ans(local(2026, 3, 5)), ans(local(2026, 3, 6), false), ans(local(2026, 3, 7))]
    const now = local(2026, 3, 20)
    const expected = stateOf(list, now)
    expect(expected?.due).toEqual(day(2026, 3, 10))
    for (const order of [[4, 3, 2, 1, 0], [2, 0, 4, 1, 3], [1, 3, 0, 4, 2]]) {
      expect(stateOf(order.map((i) => list[i]), now)).toEqual(expected)
    }
    // two answers at the same moment: the wrong one counts first, whatever the order
    const t = local(2026, 3, 9)
    const pair = [ans(t, true), ans(t, false)]
    expect(stateOf(pair, now)).toEqual(stateOf([...pair].reverse(), now))
    expect(stateOf(pair, now)?.due).toEqual(day(2026, 3, 10))
  })

  it('lists due questions with the most overdue first, then by ID, and finds the next day', () => {
    const [a, b, c] = quiz
    const notDue = bundle.lessons[1].quiz[0]
    const now = local(2026, 6, 10, 9)
    const states = reviewStates(progressOf(ans(local(2026, 6, 5), true, b), ans(local(2026, 6, 1), true, c), ans(local(2026, 6, 1), true, a), ans(local(2026, 6, 10, 8), true, notDue)), items, now)
    // a and c were due on June 2 (a comes first by ID), b on June 6
    expect(dueNow(states, now).map((s) => s.item)).toEqual([a.id, c.id, b.id])
    expect(dueNow(states, now)).toHaveLength(3)
    expect(nextDueDay(states, now)).toEqual(day(2026, 6, 11))
  })
})

describe('when a question comes back', () => {
  const now = local(2026, 5, 10, 9)
  it('says it in plain words', () => {
    expect(comesBack({ item: 'x', due: day(2026, 5, 11) }, now)).toBe('This question comes back tomorrow.')
    expect(comesBack({ item: 'x', due: day(2026, 5, 13) }, now)).toBe('This question comes back in 3 days.')
    expect(comesBack({ item: 'x', due: null }, now)).toBe('You have finished reviewing this question.')
    expect(comesBack(undefined, now)).toBe('')
  })
})

describe('rounds', () => {
  const lessonOf = (id: string) => id.slice(0, 5)
  const due = (ids: string[]): ReviewState[] => ids.map((item) => ({ item, due: day(2026, 1, 1) }))

  it('takes at most 10 questions, the most overdue ones', () => {
    const many: ReviewState[] = Array.from({ length: 15 }, (_, i) => ({ item: `u1-${String(i).padStart(2, '0')}-q1`, due: day(2026, 1, 1 + i) }))
    const round = pickRound(many, lessonOf)
    expect(round).toHaveLength(ROUND_SIZE)
    expect(new Set(round)).toEqual(new Set(many.slice(0, 10).map((s) => s.item)))
  })

  it('keeps the most overdue first when the lessons are all different', () => {
    const ids = ['u1-01-q1', 'u1-02-q1', 'u1-03-q1', 'u1-04-q1']
    expect(pickRound(due(ids), lessonOf)).toEqual(ids)
  })

  it('does not put two questions from one lesson next to each other when it can be avoided', () => {
    const ids = ['u1-01-q1', 'u1-01-q2', 'u1-01-q3', 'u1-02-q1', 'u1-02-q2', 'u1-03-q1', 'u1-03-q2', 'u1-04-q1']
    const round = pickRound(due(ids), lessonOf)
    expect([...round].sort()).toEqual([...ids].sort())
    for (let i = 1; i < round.length; i++) expect(lessonOf(round[i])).not.toBe(lessonOf(round[i - 1]))
    // the hard case: one lesson holds half of them
    const hard = ['u1-01-q1', 'u1-01-q2', 'u1-01-q3', 'u1-01-q4', 'u1-02-q1', 'u1-03-q1', 'u1-04-q1', 'u1-05-q1']
    const r2 = pickRound(due(hard), lessonOf)
    for (let i = 1; i < r2.length; i++) expect(lessonOf(r2[i])).not.toBe(lessonOf(r2[i - 1]))
  })

  it('still returns every question when they all come from one lesson', () => {
    const ids = ['u1-01-q1', 'u1-01-q2', 'u1-01-q3']
    expect(pickRound(due(ids), lessonOf)).toEqual(ids)
  })

  it('gives the same list every time', () => {
    const ids = ['u1-01-q1', 'u1-02-q1', 'u1-01-q2', 'u1-03-q1', 'u1-02-q2']
    expect(pickRound(due(ids), lessonOf)).toEqual(pickRound(due(ids), lessonOf))
    expect(pickRound([], lessonOf)).toEqual([])
  })
})

describe('a long history', () => {
  it('is read quickly and correctly: 30,000 answers to one question', () => {
    const start = new Date(2026, 0, 1, 0, 0)
    const answers = Array.from({ length: 30_000 }, (_, i) => ans(new Date(2026, 0, 1, 0, i)))
    const now = new Date(2026, 1, 20)
    const t0 = performance.now()
    const state = reviewStates(progressOf(...answers.reverse()), items, now).get(q.id)
    const ms = performance.now() - t0
    // Right at day 0 (1 day), day 1 (3 days), day 4 (7 days), day 11 (21 days): due on day 32. The rest come too early to count.
    expect(state?.due).toEqual(new Date(start.getFullYear(), 0, 1 + 32))
    // The old code copied the list for every answer and needed seconds. This limit is generous.
    expect(ms).toBeLessThan(1500)
  })
})
