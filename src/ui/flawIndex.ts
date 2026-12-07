// A short index of the "Spot the flaw" items, grouped by the lesson they belong to.

import type { FlawItem, Lesson } from '../content/types.ts'

export interface FlawIndexGroup {
  lessonId: string
  title: string
  items: { id: string; label: string }[]
}

const WORDS = 8

/** The first 8 words of an argument as plain text: quotation marks and line breaks removed, "…" added if cut. */
export function flawLabel(argument: string): string {
  const words = argument
    .replace(/["'“”‘’«»„‟`]/g, (m) => (m === "'" || m === '’' ? m : ''))
    .split(/\s+/)
    .filter((w) => w !== '')
  const cut = words.length > WORDS
  return words.slice(0, WORDS).join(' ') + (cut ? '…' : '')
}

/** Flaw items grouped by lesson, in the order the lessons are given. Lessons with no items are left out. */
export function flawIndex(lessons: Pick<Lesson, 'id' | 'title'>[], flaws: Pick<FlawItem, 'id' | 'lesson' | 'argument'>[]): FlawIndexGroup[] {
  return lessons
    .map((l) => ({
      lessonId: l.id,
      title: l.title,
      items: flaws.filter((f) => f.lesson === l.id).map((f) => ({ id: f.id, label: flawLabel(f.argument) })),
    }))
    .filter((g) => g.items.length > 0)
}
