// "You answered an earlier version": answers kept in storage for a question or
// task that has changed since. They are never counted as current, and are
// never deleted. This only finds them so the page can say so.

import type { Answerable } from '../content/types.ts'
import { answerStatus, type Progress, type SavedWriting } from './model.ts'

/**
 * For every question with an answer to an earlier version and none to the current one:
 * the time of the newest earlier answer. One pass over the answers, so it stays fast with a long history.
 */
export function earlierAnswerTimes(progress: Progress, items: Map<string, Answerable>): Map<string, string> {
  const newest = new Map<string, string>()
  const current = new Set<string>()
  for (const a of progress.answers) {
    const status = answerStatus(a, items)
    if (status === 'current') current.add(a.item)
    else if (status === 'outdated' && (newest.get(a.item) ?? '') < a.at) newest.set(a.item, a.at)
  }
  for (const id of current) newest.delete(id)
  return newest
}

/** The time of the newest earlier answer to one question, when there is no current one. */
export const earlierAnswerAt = (progress: Progress, items: Map<string, Answerable>, itemId: string): string | undefined =>
  earlierAnswerTimes(progress, items).get(itemId)

/** For each task that has no answer to its current version: the newest answer to an earlier version. */
export function earlierWritings(progress: Progress, tasks: { id: string; version: number }[]): Map<string, SavedWriting> {
  const byTask = new Map<string, SavedWriting[]>()
  for (const w of progress.writing) {
    const list = byTask.get(w.task)
    if (list) list.push(w)
    else byTask.set(w.task, [w])
  }
  const out = new Map<string, SavedWriting>()
  for (const t of tasks) {
    const list = byTask.get(t.id)
    if (!list || list.some((w) => w.task_version === t.version)) continue
    out.set(t.id, list.reduce((n, w) => (n.at < w.at ? w : n)))
  }
  return out
}

/** The newest saved answer to an earlier version of a task, when there is none for the current one. */
export const earlierWriting = (progress: Progress, task: { id: string; version: number }): SavedWriting | undefined =>
  earlierWritings(progress, [task]).get(task.id)

export const earlierDay = (at: string) => new Date(at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })

export const EARLIER_NOTE = (at: string, what: 'question' | 'task') =>
  `You answered an earlier version of this ${what} on ${earlierDay(at)}. The ${what} has changed since then. Please answer it again.`
