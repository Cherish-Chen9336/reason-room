// Table of contents: the lessons on the page and the sections inside each one.

import type { Lesson } from '../content/types.ts'

export interface TocEntry {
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

/** The id a heading inside a lesson's body gets, unique across the page. */
export function headingId(lessonId: string, text: string): string {
  return `${lessonId}-${slug(text)}`
}

/** The sections of one lesson, in page order: its "## " headings, then Quiz and Writing task. */
export function lessonSections(lesson: Lesson): TocEntry[] {
  const headings = [...lesson.body.matchAll(/^## +(.+?)\s*$/gm)].map((m) => {
    const label = m[1].replace(/[*_`]/g, '')
    return { id: headingId(lesson.id, label), label }
  })
  const extra: TocEntry[] = []
  if (lesson.quiz.some((q) => !q.retired)) extra.push({ id: `${lesson.id}-quiz`, label: 'Quiz' })
  if (lesson.writing.some((w) => !w.retired)) extra.push({ id: `${lesson.id}-writing`, label: 'Writing task' })
  return [...headings, ...extra]
}
