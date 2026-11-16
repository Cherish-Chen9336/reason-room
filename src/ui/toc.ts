// The page shows one section at a time. This file splits lessons into those
// sections and lists them in reading order.

import type { Lesson } from '../content/types.ts'

export type SectionKind = 'text' | 'quiz' | 'writing' | 'flaws'

export interface Section {
  /** Unique across the page, e.g. "u1-01-the-swap-test". */
  id: string
  label: string
  kind: SectionKind
  /** The lesson this section belongs to; absent for "Spot the flaw". */
  lessonId?: string
  /** Text sections only: the Markdown, starting with its own "## " heading. */
  markdown?: string
}

export const FLAWS_ID = 'spot-the-flaw'

/** Turns heading text into a safe id part: "The swap test" → "the-swap-test". */
export function slug(text: string): string {
  return text
    .replace(/[*_`]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Splits a lesson body at its "## " headings. Text before the first heading
 * joins the first section; a body with no headings is one section, "Lesson".
 */
export function splitBody(lessonId: string, body: string): Section[] {
  const parts = body.split(/^(?=## )/m)
  const intro = parts[0].startsWith('## ') ? '' : parts.shift()!
  if (parts.length === 0) return [{ id: `${lessonId}-lesson`, label: 'Lesson', kind: 'text', lessonId, markdown: intro.trim() }]
  return parts.map((part, i) => {
    const label = part.slice(3, part.indexOf('\n') === -1 ? undefined : part.indexOf('\n')).trim().replace(/[*_`]/g, '')
    const markdown = (i === 0 && intro.trim() ? `${intro.trim()}\n\n${part}` : part).trim()
    return { id: `${lessonId}-${slug(label)}`, label, kind: 'text' as const, lessonId, markdown }
  })
}

/** One lesson's sections in reading order: its text sections, then Quiz and Writing task. */
export function lessonSections(lesson: Lesson): Section[] {
  const out = splitBody(lesson.id, lesson.body)
  if (lesson.quiz.some((q) => !q.retired)) out.push({ id: `${lesson.id}-quiz`, label: 'Quiz', kind: 'quiz', lessonId: lesson.id })
  if (lesson.writing.some((w) => !w.retired)) out.push({ id: `${lesson.id}-writing`, label: 'Writing task', kind: 'writing', lessonId: lesson.id })
  return out
}

/** Every section on the page in reading order, ending with "Spot the flaw" when there are flaw items. */
export function pageSections(lessons: Lesson[], hasFlaws: boolean): Section[] {
  const out = lessons.flatMap(lessonSections)
  if (hasFlaws) out.push({ id: FLAWS_ID, label: 'Spot the flaw', kind: 'flaws' })
  return out
}
