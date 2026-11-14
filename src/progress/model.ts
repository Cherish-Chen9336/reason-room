// Saved progress, shared by both apps (docs/content-format.md, "Saved progress").
// Answers are saved by item ID + option ID, never by position, and are never
// deleted when content changes: they are interpreted against the current content.

import type { Answerable, ContentBundle } from '../content/types.ts'

export const PROGRESS_FORMAT = 1

export interface SavedAnswer {
  item: string
  item_version: number
  chose: string
  correct: boolean
  /** ISO time. */
  at: string
  release: string
}

export interface SavedWriting {
  task: string
  task_version: number
  text: string
  /** Checklist lines the learner ticked, by index. */
  ticked: number[]
  at: string
  release: string
}

export interface Progress {
  progress_format: number
  answers: SavedAnswer[]
  writing: SavedWriting[]
}

export const emptyProgress = (): Progress => ({ progress_format: PROGRESS_FORMAT, answers: [], writing: [] })

/**
 * How a saved answer relates to the current content:
 * - current: same item version; counts toward mastery
 * - outdated: the item's meaning changed since (higher version)
 * - retired: the item was retired
 * - unknown: the item no longer exists (should not happen: IDs are never deleted after release)
 */
export type AnswerStatus = 'current' | 'outdated' | 'retired' | 'unknown'

export function indexItems(bundle: ContentBundle): Map<string, Answerable> {
  const map = new Map<string, Answerable>()
  for (const l of bundle.lessons) for (const q of l.quiz) map.set(q.id, q)
  for (const f of bundle.flaws) map.set(f.id, f)
  return map
}

export function answerStatus(a: SavedAnswer, items: Map<string, Answerable>): AnswerStatus {
  const item = items.get(a.item)
  if (!item) return 'unknown'
  if (item.retired) return 'retired'
  return item.version === a.item_version ? 'current' : 'outdated'
}

/** Builds the record for a choice. Correctness comes from the content, by option ID. */
export function recordAnswer(item: Answerable, optionId: string, release: string, now = new Date()): SavedAnswer {
  const option = item.options.find((o) => o.id === optionId)
  if (!option) throw new Error(`option ${optionId} is not part of ${item.id}`)
  return {
    item: item.id,
    item_version: item.version,
    chose: optionId,
    correct: option.correct === true,
    at: now.toISOString(),
    release,
  }
}

/** The latest current answer for each item. Outdated, retired, and unknown answers are left out. */
export function latestCurrent(progress: Progress, items: Map<string, Answerable>): Map<string, SavedAnswer> {
  const latest = new Map<string, SavedAnswer>()
  for (const a of progress.answers) {
    if (answerStatus(a, items) !== 'current') continue
    const prev = latest.get(a.item)
    if (!prev || prev.at <= a.at) latest.set(a.item, a)
  }
  return latest
}

/**
 * Reads progress saved by any version of the app. Anything unreadable becomes
 * empty progress, but a newer format is refused, so an old app can't overwrite it.
 */
export function parseProgress(raw: unknown): Progress {
  if (!raw || typeof raw !== 'object') return emptyProgress()
  const p = raw as Partial<Progress>
  if (typeof p.progress_format === 'number' && p.progress_format > PROGRESS_FORMAT) {
    throw new Error(`progress was saved by a newer version of the app (format ${p.progress_format})`)
  }
  return {
    progress_format: PROGRESS_FORMAT,
    answers: Array.isArray(p.answers) ? p.answers.filter(isAnswer) : [],
    writing: Array.isArray(p.writing) ? p.writing.filter(isWriting) : [],
  }
}

function isAnswer(a: unknown): a is SavedAnswer {
  const x = a as SavedAnswer
  return !!x && typeof x.item === 'string' && typeof x.chose === 'string' && typeof x.item_version === 'number' && typeof x.at === 'string'
}

function isWriting(w: unknown): w is SavedWriting {
  const x = w as SavedWriting
  return !!x && typeof x.task === 'string' && typeof x.text === 'string' && typeof x.task_version === 'number' && Array.isArray(x.ticked)
}
