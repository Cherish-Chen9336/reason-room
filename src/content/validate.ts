// Checks a content bundle against the rules in docs/content-format.md.
// Pure function: no file access, so the tests and the build script share it.

import { BOOKS, type ContentBundle, type Option } from './types.ts'

export const ID_PATTERNS = {
  unit: /^u[1-9]\d*$/,
  lesson: /^u[1-9]\d*-\d{2}$/,
  question: /^u[1-9]\d*-\d{2}-q[1-9]\d*$/,
  writing: /^u[1-9]\d*-\d{2}-w[1-9]\d*$/,
  flaw: /^f-u[1-9]\d*-\d{3}$/,
} as const

/** Raw HTML tags are not allowed anywhere in content (it is shown as plain Markdown). */
const HTML_TAG = /<\/?[a-z][^>]*>/i

const SETTINGS = new Set(['work', 'interview', 'daily', 'news'])

export interface ValidateOptions {
  /** Every ID ever released. Each must still exist (it may be retired, never deleted). */
  registry?: string[]
}

export function validate(bundle: ContentBundle, opts: ValidateOptions = {}): string[] {
  const errors: string[] = []
  const seen = new Set<string>()

  const claim = (id: string, kind: keyof typeof ID_PATTERNS, where: string) => {
    if (typeof id !== 'string' || !ID_PATTERNS[kind].test(id)) {
      errors.push(`${where}: ${kind} ID "${id}" does not match the pattern`)
    }
    if (seen.has(id)) errors.push(`${where}: duplicate ID "${id}"`)
    seen.add(id)
  }

  const checkText = (text: unknown, where: string) => {
    if (typeof text !== 'string' || text.trim() === '') {
      errors.push(`${where}: text is missing`)
      return
    }
    if (HTML_TAG.test(text)) errors.push(`${where}: contains an HTML tag`)
  }

  const checkVersion = (v: unknown, where: string) => {
    if (!Number.isInteger(v) || (v as number) < 1) errors.push(`${where}: version must be a whole number of at least 1`)
  }

  const checkOptions = (itemId: string, options: Option[], where: string) => {
    if (!Array.isArray(options) || options.length < 2) {
      errors.push(`${where}: needs at least 2 options`)
      return
    }
    const correct = options.filter((o) => o.correct === true).length
    if (correct !== 1) errors.push(`${where}: needs exactly 1 correct option, has ${correct}`)
    options.forEach((o, i) => {
      const w = `${where} option ${i + 1}`
      const expected = new RegExp(`^${itemId}-[a-z]$`)
      if (!expected.test(o.id)) errors.push(`${w}: option ID "${o.id}" must be "${itemId}-" plus one letter`)
      if (seen.has(o.id)) errors.push(`${w}: duplicate ID "${o.id}"`)
      seen.add(o.id)
      checkText(o.text, `${w} text`)
      checkText(o.why, `${w} why`)
    })
  }

  const checkDifficulty = (d: unknown, where: string) => {
    if (d !== 1 && d !== 2 && d !== 3) errors.push(`${where}: difficulty must be 1, 2, or 3`)
  }

  if (bundle.format_version !== 1) errors.push(`format_version must be 1`)

  const lessonIds = new Set(bundle.lessons.map((l) => l.id))
  const unitIds = new Set(bundle.units.map((u) => u.id))

  for (const unit of bundle.units) {
    claim(unit.id, 'unit', `unit ${unit.id}`)
    checkText(unit.title, `unit ${unit.id} title`)
    for (const id of unit.lessons) {
      if (!lessonIds.has(id)) errors.push(`unit ${unit.id}: lists lesson "${id}", which does not exist`)
    }
  }

  for (const lesson of bundle.lessons) {
    const where = `lesson ${lesson.id}`
    claim(lesson.id, 'lesson', where)
    checkVersion(lesson.version, where)
    if (!unitIds.has(lesson.unit)) errors.push(`${where}: unit "${lesson.unit}" does not exist`)
    else if (!lesson.id.startsWith(`${lesson.unit}-`)) errors.push(`${where}: ID must start with its unit "${lesson.unit}-"`)
    const listed = bundle.units.some((u) => u.lessons.includes(lesson.id))
    if (!listed && !lesson.retired) errors.push(`${where}: not listed in any unit`)
    checkText(lesson.title, `${where} title`)
    checkText(lesson.skill, `${where} skill`)
    checkText(lesson.body, `${where} body`)
    if (!Number.isInteger(lesson.minutes) || lesson.minutes < 1) errors.push(`${where}: minutes must be a whole number`)
    if (!Array.isArray(lesson.based_on) || lesson.based_on.length === 0) errors.push(`${where}: based_on is empty`)
    for (const ref of lesson.based_on ?? []) {
      const book = BOOKS[ref.book]
      if (!book) errors.push(`${where}: unknown book "${ref.book}"`)
      else {
        if (ref.edition !== book.edition) errors.push(`${where}: ${ref.book} must be edition ${book.edition}`)
        if (!Number.isInteger(ref.chapter) || ref.chapter < 1 || ref.chapter > book.chapters) {
          errors.push(`${where}: ${ref.book} has no chapter ${ref.chapter}`)
        }
      }
    }
    for (const t of lesson.key_terms ?? []) {
      checkText(t.term, `${where} key term`)
      checkText(t.meaning, `${where} key term "${t.term}"`)
    }
    for (const q of lesson.quiz) {
      const w = `question ${q.id}`
      claim(q.id, 'question', w)
      if (!q.id.startsWith(`${lesson.id}-`)) errors.push(`${w}: must start with its lesson "${lesson.id}-"`)
      checkVersion(q.version, w)
      checkDifficulty(q.difficulty, w)
      checkText(q.prompt, `${w} prompt`)
      checkOptions(q.id, q.options, w)
    }
    for (const t of lesson.writing) {
      const w = `writing task ${t.id}`
      claim(t.id, 'writing', w)
      if (!t.id.startsWith(`${lesson.id}-`)) errors.push(`${w}: must start with its lesson "${lesson.id}-"`)
      checkVersion(t.version, w)
      checkText(t.task, `${w} task`)
      checkText(t.model_answer, `${w} model answer`)
      if (!Array.isArray(t.checklist) || t.checklist.length === 0) errors.push(`${w}: checklist is empty`)
      t.checklist?.forEach((c, i) => checkText(c, `${w} checklist ${i + 1}`))
      if (t.hints !== undefined && (!Array.isArray(t.hints) || t.hints.length === 0)) errors.push(`${w}: hints must be a non-empty list, or left out`)
      if (Array.isArray(t.hints)) t.hints.forEach((h, i) => checkText(h, `${w} hint ${i + 1}`))
    }
  }

  for (const f of bundle.flaws) {
    const w = `flaw item ${f.id}`
    claim(f.id, 'flaw', w)
    checkVersion(f.version, w)
    checkDifficulty(f.difficulty, w)
    if (!lessonIds.has(f.lesson)) errors.push(`${w}: lesson "${f.lesson}" does not exist`)
    if (!SETTINGS.has(f.setting)) errors.push(`${w}: setting "${f.setting}" is not one of work, interview, daily, news`)
    checkText(f.argument, `${w} argument`)
    checkOptions(f.id, f.options, w)
  }

  for (const id of opts.registry ?? []) {
    if (!seen.has(id)) errors.push(`released ID "${id}" is missing: retire it instead of deleting it`)
  }

  return errors
}

/** Every ID in the bundle, for the release registry. */
export function allIds(bundle: ContentBundle): string[] {
  const ids: string[] = []
  for (const u of bundle.units) ids.push(u.id)
  for (const l of bundle.lessons) {
    ids.push(l.id)
    for (const q of l.quiz) ids.push(q.id, ...q.options.map((o) => o.id))
    for (const t of l.writing) ids.push(t.id)
  }
  for (const f of bundle.flaws) ids.push(f.id, ...f.options.map((o) => o.id))
  return ids
}
