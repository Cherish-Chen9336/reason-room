// A short index of the "Spot the flaw" items, grouped by the lesson they belong to.

import type { FlawItem, Lesson } from '../content/types.ts'

export interface FlawIndexGroup {
  lessonId: string
  title: string
  items: { id: string; label: string }[]
}

const WORDS = 8

// Quotation marks (straight or curly, single or double, guillemets) at the start or end of a word.
// Apostrophes inside a word (don't, author's) are not at an edge, so they stay.
const LEADING_QUOTES = /^["'“”‘’«»„‟`]+/
const TRAILING_QUOTES = /["'“”‘’«»„‟`]+$/

// Remove quotation marks at the edges of one word. A single apostrophe after an "s" (authors', dogs')
// is a plural possessive, so it stays, unless the word also opens with a quote (then it closes that quote).
function stripEdgeQuotes(word: string): string {
  const opened = LEADING_QUOTES.test(word)
  const body = word.replace(LEADING_QUOTES, '')
  const trailing = body.match(TRAILING_QUOTES)?.[0] ?? ''
  const stem = body.slice(0, body.length - trailing.length)
  const possessive = !opened && /^['’]$/.test(trailing) && /s$/i.test(stem)
  return possessive ? body : stem
}

/** The first 8 words of an argument as plain text: quotation marks and line breaks removed, "…" added if cut. */
export function flawLabel(argument: string): string {
  const words = argument
    .split(/\s+/)
    .map(stripEdgeQuotes)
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
