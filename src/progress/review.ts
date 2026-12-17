// Daily review: which questions are ready today. Worked out from the saved
// answers every time. Nothing here is stored, so the saved format is unchanged.
//
// Rules, for each question, using its answers to the current version, oldest first
// (answers dated after "now" are ignored):
// - The first answer, right or wrong: the question comes back 1 day later.
// - A right answer on or after the day it was due: the next step (1, 3, 7, 21 days),
//   counted from the day of that answer. A right answer at the 21-day step: finished.
// - A right answer before the due day (for example "Try again" the same day): nothing changes.
// - A wrong answer, at any time, even after "finished": back to 1 day, counted from that answer.
// Days are local calendar days, so an answer in the evening is due the next morning.
// Known limit: a right answer given inside the lesson on or after the due day counts too.

import type { Answerable } from '../content/types.ts'
import { answerStatus, type Progress, type SavedAnswer } from './model.ts'

export const REVIEW_STEPS = [1, 3, 7, 21]
export const ROUND_SIZE = 10

/** Midnight at the start of the local day. */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** The local day `n` days later. setDate keeps this right across month ends and clock changes. */
export function addDays(day: Date, n: number): Date {
  const out = startOfDay(day)
  out.setDate(out.getDate() + n)
  return out
}

/** Whole local days from `a` to `b` (negative when b is earlier). */
export function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86_400_000)
}

export interface ReviewState {
  item: string
  /** The local day it comes back, or null when reviewing is finished. */
  due: Date | null
}

function inOrder(a: SavedAnswer, b: SavedAnswer): number {
  if (a.at !== b.at) return a.at < b.at ? -1 : 1
  if (a.correct !== b.correct) return a.correct ? 1 : -1 // same moment: the wrong one counts first
  return a.chose < b.chose ? -1 : a.chose > b.chose ? 1 : 0
}

/** Where each question stands. Only questions with a current answer are listed. */
export function reviewStates(progress: Progress, items: Map<string, Answerable>, now: Date): Map<string, ReviewState> {
  const byItem = new Map<string, SavedAnswer[]>()
  for (const a of progress.answers) {
    if (answerStatus(a, items) !== 'current') continue
    if (new Date(a.at).getTime() > now.getTime()) continue
    const list = byItem.get(a.item)
    if (list) list.push(a)
    else byItem.set(a.item, [a])
  }
  const states = new Map<string, ReviewState>()
  for (const [item, list] of byItem) {
    let step = 0
    let due: Date | null = null
    list.sort(inOrder)
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      const day = startOfDay(new Date(a.at))
      if (i === 0 || !a.correct) {
        step = 0
        due = addDays(day, REVIEW_STEPS[0])
      } else if (due !== null && day.getTime() >= due.getTime()) {
        if (step === REVIEW_STEPS.length - 1) due = null
        else due = addDays(day, REVIEW_STEPS[++step])
      }
    }
    states.set(item, { item, due })
  }
  return states
}

/** The questions ready on this day, the most overdue first (then by ID, so the order never changes). */
export function dueNow(states: Map<string, ReviewState>, now: Date): ReviewState[] {
  const today = startOfDay(now).getTime()
  return [...states.values()]
    .filter((s) => s.due !== null && s.due.getTime() <= today)
    .sort((a, b) => a.due!.getTime() - b.due!.getTime() || (a.item < b.item ? -1 : a.item > b.item ? 1 : 0))
}

/** The earliest day a question not yet due comes back, or null. */
export function nextDueDay(states: Map<string, ReviewState>, now: Date): Date | null {
  const today = startOfDay(now).getTime()
  let next: Date | null = null
  for (const s of states.values()) if (s.due !== null && s.due.getTime() > today && (next === null || s.due < next)) next = s.due
  return next
}

/** The questions for one round: at most `limit`, the most overdue ones, in an order that avoids two from one lesson in a row when it can. */
export function pickRound(due: ReviewState[], lessonOf: (item: string) => string, limit = ROUND_SIZE): string[] {
  const left = due.slice(0, limit).map((s) => s.item)
  const out: string[] = []
  while (left.length > 0) {
    const last = out.length > 0 ? lessonOf(out[out.length - 1]) : null
    const count = new Map<string, number>()
    for (const id of left) count.set(lessonOf(id), (count.get(lessonOf(id)) ?? 0) + 1)
    // From the lessons that differ from the last one, take the one with the most left (the earliest among equals).
    let best = -1
    for (let i = 0; i < left.length; i++) {
      const lesson = lessonOf(left[i])
      if (lesson === last) continue
      if (best < 0 || count.get(lesson)! > count.get(lessonOf(left[best]))!) best = i
    }
    out.push(...left.splice(best < 0 ? 0 : best, 1))
  }
  return out
}

/** When a question comes back, in plain words. */
export function comesBack(state: ReviewState | undefined, now: Date): string {
  if (!state) return ''
  if (state.due === null) return 'You have finished reviewing this question.'
  const days = daysBetween(now, state.due)
  if (days <= 0) return 'This question is ready again today.'
  return days === 1 ? 'This question comes back tomorrow.' : `This question comes back in ${days} days.`
}
