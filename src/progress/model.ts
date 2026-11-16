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

/** Every answerable item by ID. Items in a retired lesson count as retired too. */
export function indexItems(bundle: ContentBundle): Map<string, Answerable> {
  const map = new Map<string, Answerable>()
  const retiredLessons = new Set(bundle.lessons.filter((l) => l.retired).map((l) => l.id))
  for (const l of bundle.lessons) for (const q of l.quiz) map.set(q.id, l.retired ? { ...q, retired: true } : q)
  for (const f of bundle.flaws) map.set(f.id, retiredLessons.has(f.lesson) ? { ...f, retired: true } : f)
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

/** Longest writing answer accepted, so one answer can never fill a storage document. */
export const MAX_WRITING_CHARS = 4000

export interface ReadResult {
  progress: Progress
  /** Saved records that could not be read. They are left out here, and the stores never overwrite them. */
  rejected: number
  /** A problem found while loading that the learner should know about. */
  problem?: string
}

/**
 * Reads progress saved by any version of the app. Unreadable records are
 * counted, not silently lost. A newer format is refused, so an old app can't
 * overwrite it.
 */
export function readProgress(raw: unknown): ReadResult {
  if (raw === null || raw === undefined) return { progress: emptyProgress(), rejected: 0 }
  if (typeof raw !== 'object' || Array.isArray(raw)) return { progress: emptyProgress(), rejected: 1 }
  const p = raw as Partial<Progress>
  if (typeof p.progress_format === 'number' && p.progress_format > PROGRESS_FORMAT) {
    throw new Error(`progress was saved by a newer version of the app (format ${p.progress_format})`)
  }
  let rejected = 0
  const keep = <T>(list: unknown, ok: (x: unknown) => x is T): T[] => {
    if (list === undefined) return []
    if (!Array.isArray(list)) {
      rejected++
      return []
    }
    const good = list.filter(ok)
    rejected += list.length - good.length
    return good
  }
  return {
    progress: { progress_format: PROGRESS_FORMAT, answers: keep(p.answers, isAnswer), writing: keep(p.writing, isWriting) },
    rejected,
  }
}

export const parseProgress = (raw: unknown): Progress => readProgress(raw).progress

const answerKey = (a: SavedAnswer) => `${a.item}|${a.item_version}|${a.chose}|${a.at}`
const writingKey = (w: SavedWriting) => `${w.task}|${w.task_version}|${w.at}|${w.text}`

/** The records in `a` that are not in `b`. */
export function subtractProgress(a: Progress, b: Progress): Progress {
  const answers = new Set(b.answers.map(answerKey))
  const writing = new Set(b.writing.map(writingKey))
  return { progress_format: PROGRESS_FORMAT, answers: a.answers.filter((x) => !answers.has(answerKey(x))), writing: a.writing.filter((x) => !writing.has(writingKey(x))) }
}

export const isEmpty = (p: Progress) => p.answers.length === 0 && p.writing.length === 0

/** Combines progress from several places. Records are never dropped, only duplicates. Oldest first. */
export function mergeProgress(...parts: Progress[]): Progress {
  const answers = new Map<string, SavedAnswer>()
  const writing = new Map<string, SavedWriting>()
  for (const p of parts) {
    for (const a of p.answers) answers.set(answerKey(a), a)
    for (const w of p.writing) writing.set(writingKey(w), w)
  }
  const byTime = <T extends { at: string }>(x: T, y: T) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0)
  return { progress_format: PROGRESS_FORMAT, answers: [...answers.values()].sort(byTime), writing: [...writing.values()].sort(byTime) }
}

const isVersion = (v: unknown) => Number.isInteger(v) && (v as number) >= 1
const isTime = (t: unknown) => typeof t === 'string' && !Number.isNaN(Date.parse(t))

function isAnswer(a: unknown): a is SavedAnswer {
  const x = a as SavedAnswer
  return (
    !!x && typeof x === 'object' &&
    typeof x.item === 'string' && typeof x.chose === 'string' && isVersion(x.item_version) &&
    typeof x.correct === 'boolean' && isTime(x.at) && typeof x.release === 'string'
  )
}

function isWriting(w: unknown): w is SavedWriting {
  const x = w as SavedWriting
  return (
    !!x && typeof x === 'object' &&
    typeof x.task === 'string' && typeof x.text === 'string' && isVersion(x.task_version) &&
    Array.isArray(x.ticked) && x.ticked.every((i) => Number.isInteger(i) && i >= 0) &&
    isTime(x.at) && typeof x.release === 'string'
  )
}

/**
 * The newest saved answer to this version of a writing task, so it can be
 * shown again after a reload. Answers to an earlier version are kept in
 * storage but not shown here (the task may have changed).
 */
export function latestWriting(progress: Progress, task: { id: string; version: number }): SavedWriting | undefined {
  let latest: SavedWriting | undefined
  for (const w of progress.writing) {
    if (w.task !== task.id || w.task_version !== task.version) continue
    if (!latest || latest.at <= w.at) latest = w
  }
  return latest
}
