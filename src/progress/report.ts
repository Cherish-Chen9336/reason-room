// The exported progress file: a Markdown report people can read, with the
// raw saved data at the end so a later Import can load it back exactly.

import type { Answerable, ContentBundle, FlawItem, QuizItem } from '../content/types.ts'
import { answerStatus, indexItems, parseProgress, type Progress, type SavedAnswer, type SavedWriting } from './model.ts'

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
    if (flaws.length) out.push('### Spot the flaw', '', ...flaws.map((f: FlawItem) => answerLine(f, f.argument, answers.get(f.id)!)), '')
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
