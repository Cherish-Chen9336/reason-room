// The content bundle: the one JSON file both apps read.
// Its shape is described in docs/content-format.md.

export const FORMAT_VERSION = 1

export type BookId = 'beyond-feelings' | 'craft-of-research'

/** Editions the course is based on, and their chapter counts (for checking `based_on`). */
export const BOOKS: Record<BookId, { title: string; edition: number; chapters: number }> = {
  'beyond-feelings': { title: 'Beyond Feelings: A Guide to Critical Thinking', edition: 9, chapters: 19 },
  'craft-of-research': { title: 'The Craft of Research', edition: 4, chapters: 17 },
}

export interface SourceRef {
  book: BookId
  edition: number
  chapter: number
  pages?: string
}

/** A place in the owner's own copy of a book to read. Never holds book text. */
export interface ReadInBook {
  book: BookId
  edition: number
  chapter: number
  pages: string
  /** Plain-English hint, 30 words or fewer, no quotation marks. */
  note: string
}

export interface KeyTerm {
  term: string
  meaning: string
}

export interface Option {
  id: string
  text: string
  correct?: boolean
  why: string
}

export interface QuizItem {
  id: string
  version: number
  difficulty: 1 | 2 | 3
  prompt: string
  options: Option[]
  retired?: boolean
}

export interface WritingTask {
  id: string
  version: number
  task: string
  model_answer: string
  checklist: string[]
  /** Optional hints, shown one at a time on request (the most help comes last). */
  hints?: string[]
  /**
   * Optional, private page only: lets the learner write about her own problem.
   * A general checklist (no names or facts from the given case) and optional hints.
   */
  own_problem?: { checklist: string[]; hints?: string[]; context_label?: string }
  retired?: boolean
}

export type Setting = 'work' | 'interview' | 'daily' | 'news'

export interface FlawItem {
  id: string
  version: number
  lesson: string
  setting: Setting
  difficulty: 1 | 2 | 3
  argument: string
  options: Option[]
  retired?: boolean
}

export type LessonKind = 'review'

export interface Lesson {
  id: string
  version: number
  unit: string
  title: string
  /**
   * Optional. `review` marks the final review: it has mixed flaw items and writing tasks, no quiz,
   * and its sections are labelled "Mixed arguments" and "Writing tasks". Left out = an ordinary lesson.
   */
  kind?: LessonKind
  minutes: number
  skill: string
  based_on: SourceRef[]
  /** Optional page pointers shown in a "Read in the book" box. */
  read_in_book?: ReadInBook[]
  key_terms: KeyTerm[]
  /** Lesson text in Markdown (no HTML). */
  body: string
  quiz: QuizItem[]
  writing: WritingTask[]
  retired?: boolean
}

export interface Unit {
  id: string
  title: string
  /** Lesson IDs in teaching order. */
  lessons: string[]
}

export interface ContentBundle {
  format_version: number
  /** Short hash of the content, e.g. "ab12cd34". The same content always gives the same value. */
  content_release: string
  units: Unit[]
  lessons: Lesson[]
  flaws: FlawItem[]
}

/** Anything a saved answer can point at. */
export type Answerable = QuizItem | FlawItem
