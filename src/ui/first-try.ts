// The "First try" count at the end of the final review's mixed arguments.
// A pure function: it reads saved answers and counts nothing else. No grade, no praise or blame.

import type { Answerable } from '../content/types.ts'
import { answerStatus, type Progress, type SavedAnswer } from '../progress/model.ts'

export interface FirstTry {
  right: number
  total: number
}

/**
 * How many of these items were right on the first try. The first try is the oldest answer to the
 * current version of the item, so a later "Try again" never changes it. Answers to an earlier
 * version, retired items and unknown items are not counted. When two answers have the same time,
 * the wrong one counts first (the same rule as the daily review).
 * Returns nothing until every item has a current answer.
 */
export function firstTry(progress: Progress, items: Map<string, Answerable>, ids: string[]): FirstTry | undefined {
  if (ids.length === 0) return undefined
  const want = new Set(ids)
  const first = new Map<string, SavedAnswer>()
  for (const a of progress.answers) {
    if (!want.has(a.item) || answerStatus(a, items) !== 'current') continue
    const prev = first.get(a.item)
    if (!prev || a.at < prev.at || (a.at === prev.at && prev.correct && !a.correct)) first.set(a.item, a)
  }
  if (ids.some((id) => !first.has(id))) return undefined
  return { right: ids.filter((id) => first.get(id)!.correct).length, total: ids.length }
}

/** The line shown under the mixed arguments. */
export const firstTryLine = (t: FirstTry): string => `First try: ${t.right} of ${t.total} right.`
