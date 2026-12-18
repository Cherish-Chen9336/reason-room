// The page shows one lesson at a time. This file lists the screens in order
// and splits each lesson into the sections the contents list links to.

import type { FlawItem, Lesson } from '../content/types.ts'

export type SectionKind = 'text' | 'quiz' | 'writing' | 'flaws'

export interface Section {
  /** Unique across the page, e.g. "u1-01-the-swap-test". */
  id: string
  label: string
  kind: SectionKind
  /** Text sections only: the Markdown, starting with its own "## " heading. */
  markdown?: string
}

/** One screen: a whole lesson. */
export interface Page {
  id: string
  label: string
}

/** Turns heading text into a safe id part: "The swap test" → "the-swap-test". */
export function slug(text: string): string {
  return text
    .replace(/[*_`]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/

/**
 * Splits a lesson body at its "## " headings, ignoring "## " lines inside
 * fenced code blocks. A block closes only on a fence of the same character, at
 * least as long as the opening one, with nothing after it. Text before the
 * first heading joins the first section; a body with no headings is one
 * section, "Lesson".
 */
export function splitBody(lessonId: string, body: string): Section[] {
  const chunks: string[][] = [[]]
  let open: string | null = null // the opening fence, e.g. "````"
  for (const line of body.split('\n')) {
    const f = FENCE.exec(line)
    if (open === null) {
      // A backtick fence whose info text has a backtick is not a fence in Markdown.
      if (f && !(f[1][0] === '`' && f[2].includes('`'))) open = f[1]
      else if (/^## /.test(line)) chunks.push([])
    } else if (f && f[1][0] === open[0] && f[1].length >= open.length && f[2].trim() === '') {
      open = null
    }
    chunks.at(-1)!.push(line)
  }
  const texts = chunks.map((c) => c.join('\n'))
  const intro = texts[0].trim()
  const parts = texts.slice(1)
  if (parts.length === 0) return [{ id: `${lessonId}-lesson`, label: 'Lesson', kind: 'text', markdown: intro }]
  return parts.map((part, i) => {
    const label = part.split('\n', 1)[0].slice(3).trim().replace(/[*_`]/g, '')
    const markdown = (i === 0 && intro ? `${intro}\n\n${part}` : part).trim()
    return { id: `${lessonId}-${slug(label) || 'section'}`, label, kind: 'text' as const, markdown }
  })
}

/** The live (not retired) flaw items that belong to this lesson. */
export function flawsFor(lesson: Lesson, flaws: FlawItem[]): FlawItem[] {
  return flaws.filter((f) => !f.retired && f.lesson === lesson.id)
}

/** The labels of the final review's two parts. Ordinary lessons say "Spot the flaw" and "Writing task". */
export const REVIEW_LABELS = { flaws: 'Mixed arguments', writing: 'Writing tasks' } as const

/**
 * One lesson's sections in reading order: its text sections, then Quiz and
 * Writing task, then Spot the flaw when the lesson has live flaw items.
 * The final review (`kind: review`) reads: text, then "Mixed arguments" (its flaw items),
 * then "Writing tasks". Ids are made unique, so two headings with the same words, or a
 * heading called "Quiz", never share an id.
 */
export function lessonSections(lesson: Lesson, flaws: FlawItem[] = []): Section[] {
  const out = splitBody(lesson.id, lesson.body)
  const quiz = lesson.quiz.some((q) => !q.retired)
  const writing = lesson.writing.some((w) => !w.retired)
  const hasFlaws = flawsFor(lesson, flaws).length > 0
  if (quiz) out.push({ id: `${lesson.id}-quiz`, label: 'Quiz', kind: 'quiz' })
  if (lesson.kind === 'review') {
    if (hasFlaws) out.push({ id: `${lesson.id}-mixed-arguments`, label: REVIEW_LABELS.flaws, kind: 'flaws' })
    if (writing) out.push({ id: `${lesson.id}-writing`, label: REVIEW_LABELS.writing, kind: 'writing' })
  } else {
    if (writing) out.push({ id: `${lesson.id}-writing`, label: 'Writing task', kind: 'writing' })
    if (hasFlaws) out.push({ id: `${lesson.id}-spot-the-flaw`, label: 'Spot the flaw', kind: 'flaws' })
  }
  const seen = new Set<string>()
  return out.map((s) => {
    let id = s.id
    for (let n = 2; seen.has(id); n++) id = `${s.id}-${n}`
    seen.add(id)
    return id === s.id ? s : { ...s, id }
  })
}

/** The screens in reading order: one per lesson, then the daily review and the extra screen if there are any. */
export function pages(lessons: Lesson[], extra?: Page, review?: Page): Page[] {
  return [...lessons.map((l) => ({ id: l.id, label: l.title })), ...(review ? [review] : []), ...(extra ? [extra] : [])]
}
