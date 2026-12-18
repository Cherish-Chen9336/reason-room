// The exported progress file: a Markdown report people can read, with the
// raw saved data at the end so a later Import can load it back exactly.

import type { Answerable, ContentBundle, FlawItem, QuizItem } from '../content/types.ts'
import { answerStatus, emptyProgress, indexItems, MAX_WRITING_CHARS, parseProgress, PROGRESS_FORMAT, type Progress, type SavedAnswer, type SavedWriting } from './model.ts'

const BACKUP_HEADING = '## Backup data'

const oneLine = (s: string, max = 200) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })

/** The newest record per key. */
function latestBy<T extends { at: string }>(rows: T[], key: (r: T) => string): Map<string, T> {
  const m = new Map<string, T>()
  for (const r of rows) {
    const prev = m.get(key(r))
    if (!prev || prev.at <= r.at) m.set(key(r), r)
  }
  return m
}

export function progressReport(progress: Progress, bundle: ContentBundle, now = new Date()): string {
  const items = indexItems(bundle)
  const answers = latestBy(progress.answers, (a) => a.item)
  const writing = latestBy(progress.writing, (w) => w.task)
  const right = [...answers.values()].filter((a) => a.correct).length

  const out: string[] = ['# Reason Room progress', '', `Exported ${day(now.toISOString())}.`, '']
  out.push(`**Questions answered:** ${answers.size}, ${right} right (your latest answer to each).`, '')

  const answerLine = (item: Answerable, text: string, a: SavedAnswer) => {
    const chose = item.options.find((o) => o.id === a.chose)?.text ?? a.chose
    const status = answerStatus(a, items)
    const note = status === 'outdated' ? ' *(the question changed after you answered)*' : status === 'retired' ? ' *(question retired)*' : ''
    return `- ${a.correct ? '✓' : '✗'} ${oneLine(text)}  \n  You chose: ${oneLine(chose)}${note}`
  }
  const writingBlock = (prompt: string, w: SavedWriting, checks: number, current: boolean) => [
    `**Task:** ${oneLine(prompt, 400)}${current ? '' : ' *(the task changed after you wrote this)*'}`,
    '',
    ...w.text.split('\n').map((l) => `> ${l}`),
    '',
    `Saved ${day(w.at)}. Checklist ticked: ${w.ticked.length} of ${checks}.`,
    '',
  ]

  for (const lesson of bundle.lessons) {
    const quiz = lesson.quiz.filter((q) => answers.has(q.id))
    const flaws = bundle.flaws.filter((f) => f.lesson === lesson.id && answers.has(f.id))
    const tasks = lesson.writing.filter((t) => writing.has(t.id))
    if (quiz.length + flaws.length + tasks.length === 0) continue
    out.push(`## ${lesson.title}`, '')
    if (quiz.length) out.push('### Quiz', '', ...quiz.map((q: QuizItem) => answerLine(q, q.prompt, answers.get(q.id)!)), '')
    if (flaws.length) out.push(lesson.kind === 'review' ? '### Mixed arguments' : '### Spot the flaw', '', ...flaws.map((f: FlawItem) => answerLine(f, f.argument, answers.get(f.id)!)), '')
    if (tasks.length) {
      out.push('### Writing', '')
      for (const t of tasks) {
        const w = writing.get(t.id)!
        out.push(...writingBlock(t.task, w, t.checklist.length, w.task_version === t.version))
      }
    }
  }

  // Longer fence than any run of backticks inside, so written answers can't break it.
  const json = JSON.stringify(progress, null, 1)
  let longest = 0
  for (const m of json.matchAll(/`+/g)) longest = Math.max(longest, m[0].length)
  const fence = '`'.repeat(Math.max(3, longest + 1))
  out.push(BACKUP_HEADING, '', 'This part lets Reason Room load your progress back in. Please don’t edit it.', '', `${fence}json`, json, fence, '')
  return out.join('\n')
}

/** Reads the saved data back out of an exported report (for a later Import). */
export function readBackup(markdown: string): Progress {
  // The last line that is exactly the heading. Inside the JSON block no line can
  // be (line breaks in answers are escaped), and the backup comes last.
  const headings = [...markdown.matchAll(new RegExp(`^${BACKUP_HEADING}$`, 'gm'))]
  if (headings.length === 0) throw new Error('this file has no backup data')
  const start = headings[headings.length - 1].index
  const m = /^(`{3,})json\n([\s\S]*?)\n\1$/m.exec(markdown.slice(start))
  if (!m) throw new Error('the backup data in this file is damaged')
  return parseProgress(JSON.parse(m[2]))
}

// --- Import: a strict reader for files from outside -----------------------------

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024
const MAX_ID_CHARS = 100
const MAX_TICKS = 50
const DAY_MS = 86_400_000
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

export type ImportRead =
  | { ok: true; progress: Progress; /** Records left out because they could not be used. */ skipped: number }
  | { ok: false; message: string }

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const shortText = (x: unknown): x is string => typeof x === 'string' && x.length <= MAX_ID_CHARS
const isVersion = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 1_000_000

/** The time exactly as the app writes it, and not more than a day ahead. */
const isOurTime = (x: unknown, now: Date): x is string =>
  typeof x === 'string' && ISO_TIME.test(x) && !Number.isNaN(Date.parse(x)) && new Date(x).toISOString() === x && Date.parse(x) <= now.getTime() + DAY_MS

/** A record rebuilt from the known fields only, or undefined if it can't be used. */
function cleanAnswer(x: unknown, now: Date): SavedAnswer | undefined {
  if (!isRecord(x)) return undefined
  if (!shortText(x.item) || !shortText(x.chose) || !shortText(x.release) || !isVersion(x.item_version) || typeof x.correct !== 'boolean' || !isOurTime(x.at, now)) return undefined
  return { item: x.item, item_version: x.item_version, chose: x.chose, correct: x.correct, at: x.at, release: x.release }
}

function cleanWriting(x: unknown, now: Date): SavedWriting | undefined {
  if (!isRecord(x)) return undefined
  if (!shortText(x.task) || !shortText(x.release) || !isVersion(x.task_version) || !isOurTime(x.at, now)) return undefined
  if (typeof x.text !== 'string' || x.text.length > MAX_WRITING_CHARS) return undefined
  if (!Array.isArray(x.ticked) || x.ticked.length > MAX_TICKS || !x.ticked.every((i) => Number.isInteger(i) && i >= 0 && i < 1000)) return undefined
  return { task: x.task, task_version: x.task_version, text: x.text, ticked: [...(x.ticked as number[])], at: x.at, release: x.release }
}

/**
 * Reads an exported file from outside, carefully. Every problem gives a plain
 * message, never a raw error. Records that can't be used are left out and counted.
 */
export function readBackupStrict(markdown: string, now = new Date()): ImportRead {
  if (markdown.length > MAX_IMPORT_BYTES) return { ok: false, message: 'This file is too big. A Reason Room progress file is much smaller.' }
  const text = markdown.replace(/\r\n?/g, '\n')
  const headings = [...text.matchAll(new RegExp(`^${BACKUP_HEADING}$`, 'gm'))]
  if (headings.length === 0) return { ok: false, message: 'This is not a Reason Room progress file.' }
  const damaged = { ok: false as const, message: 'The saved data in this file is damaged, so nothing was read.' }
  const m = /^(`{3,})json\n([\s\S]*?)\n\1$/m.exec(text.slice(headings[headings.length - 1].index))
  if (!m) return damaged
  let raw: unknown
  try {
    raw = JSON.parse(m[2])
  } catch {
    return damaged
  }
  if (!isRecord(raw) || typeof raw.progress_format !== 'number') return { ok: false, message: 'This is not a Reason Room progress file.' }
  if (raw.progress_format > PROGRESS_FORMAT) return { ok: false, message: 'This file was saved by a newer version of Reason Room. Please open it with the newer version.' }
  if ((raw.answers !== undefined && !Array.isArray(raw.answers)) || (raw.writing !== undefined && !Array.isArray(raw.writing))) return damaged
  const progress = emptyProgress()
  let skipped = 0
  for (const x of (raw.answers ?? []) as unknown[]) {
    const a = cleanAnswer(x, now)
    if (a) progress.answers.push(a)
    else skipped++
  }
  for (const x of (raw.writing ?? []) as unknown[]) {
    const w = cleanWriting(x, now)
    if (w) progress.writing.push(w)
    else skipped++
  }
  return { ok: true, progress, skipped }
}
