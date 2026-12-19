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

/** Quotation marks of any common kind (straight, curly, angle). Apostrophes are allowed. */
const QUOTE_MARK = /["\u201C\u201D\u201E\u201F\u00AB\u00BB]/

/**
 * Paired single quotation marks, straight (') or curly (\u2018 \u2019).
 * Opening mark: a quote at the start of the text, or after whitespace, an opening
 * bracket, or a dash, and directly followed by a letter (so '90s is not one).
 * Closing mark: a quote that follows a non-space character and is followed by the
 * end of the text, whitespace, or punctuation (not a letter or digit). So the
 * apostrophe in don't or today's is never a closing mark.
 * A note is rejected when an opening mark is followed later by a closing mark,
 * across line breaks too. Known limit: a closing quote glued to a letter, as in
 * \u2018idea\u2019s, is not caught.
 */
const SINGLE_QUOTED =
  /(?:^|(?<=[\s([{\u2013\u2014-]))['\u2018\u2019](?=\p{L})[\s\S]*?(?<=\S)['\u2018\u2019](?![\p{L}\p{N}])/u

/** The longest `read_in_book` note, in words. */
export const MAX_NOTE_WORDS = 30

const SETTINGS = new Set(['work', 'interview', 'daily', 'news'])

/**
 * What has been released (content/id-registry.json). Released IDs must still
 * exist; versions may only go up; retired items stay retired.
 */
export interface Registry {
  ids: string[]
  /** Highest released version of each versioned item. */
  versions: Record<string, number>
  /** Items released as retired. */
  retired: string[]
}

export interface ValidateOptions {
  registry?: Registry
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

  const checkFlag = (v: unknown, name: string, where: string) => {
    if (v !== undefined && typeof v !== 'boolean') errors.push(`${where}: "${name}" must be true or false (without quotes), or left out`)
  }

  /** True if `v` is a list; otherwise records the problem. */
  const isList = (v: unknown, where: string, optional = false): v is unknown[] => {
    if (Array.isArray(v)) return true
    if (!(optional && v === undefined)) errors.push(`${where} must be a list`)
    return false
  }

  const checkOptions = (itemId: string, options: Option[], where: string) => {
    if (!Array.isArray(options) || options.length < 2) {
      errors.push(`${where}: needs at least 2 options`)
      return
    }
    options.forEach((o, i) => {
      checkFlag(o.correct, 'correct', `${where} option ${i + 1}`)
      if ('retired' in o) errors.push(`${where} option ${i + 1}: options can't be retired; retire the whole question and write a new one`)
    })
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

  if (!isList(bundle.units, 'units') || !isList(bundle.lessons, 'lessons') || !isList(bundle.flaws, 'flaw items')) return errors

  const lessonIds = new Set(bundle.lessons.map((l) => l.id))
  const retiredLessons = new Set(bundle.lessons.filter((l) => l.retired === true).map((l) => l.id))
  const unitIds = new Set(bundle.units.map((u) => u.id))
  /** Versioned items seen, for the registry checks: id → [version, retired]. */
  const versioned = new Map<string, [unknown, boolean]>()

  for (const unit of bundle.units) {
    claim(unit.id, 'unit', `unit ${unit.id}`)
    checkText(unit.title, `unit ${unit.id} title`)
    if (!isList(unit.lessons, `unit ${unit.id} lessons`)) continue
    for (const id of unit.lessons) {
      if (!lessonIds.has(id)) errors.push(`unit ${unit.id}: lists lesson "${id}", which does not exist`)
      else if (retiredLessons.has(id)) errors.push(`unit ${unit.id}: lists lesson "${id}", which is retired`)
    }
  }

  for (const lesson of bundle.lessons) {
    const where = `lesson ${lesson.id}`
    claim(lesson.id, 'lesson', where)
    checkVersion(lesson.version, where)
    checkFlag(lesson.retired, 'retired', where)
    versioned.set(lesson.id, [lesson.version, lesson.retired === true])
    const kind = (lesson as { kind?: unknown }).kind
    if (kind !== undefined && kind !== 'review') errors.push(`${where}: kind must be "review", or left out (an ordinary lesson)`)
    if (kind === 'review' && lesson.retired !== true) {
      if (Array.isArray(lesson.quiz) && lesson.quiz.length > 0) errors.push(`${where}: a review lesson has no quiz`)
      if (!bundle.flaws.some((f) => f.lesson === lesson.id && f.retired !== true)) errors.push(`${where}: a review lesson needs at least one live flaw item`)
      if (!Array.isArray(lesson.writing) || !lesson.writing.some((t) => t.retired !== true)) errors.push(`${where}: a review lesson needs at least one live writing task`)
    }
    if (!unitIds.has(lesson.unit)) errors.push(`${where}: unit "${lesson.unit}" does not exist`)
    else if (!lesson.id.startsWith(`${lesson.unit}-`)) errors.push(`${where}: ID must start with its unit "${lesson.unit}-"`)
    const listed = bundle.units.some((u) => u.lessons.includes(lesson.id))
    if (!listed && !lesson.retired) errors.push(`${where}: not listed in any unit`)
    checkText(lesson.title, `${where} title`)
    checkText(lesson.skill, `${where} skill`)
    checkText(lesson.body, `${where} body`)
    if (!Number.isInteger(lesson.minutes) || lesson.minutes < 1) errors.push(`${where}: minutes must be a whole number`)
    if (!Array.isArray(lesson.based_on) || lesson.based_on.length === 0) errors.push(`${where}: based_on is empty`)
    for (const ref of Array.isArray(lesson.based_on) ? lesson.based_on : []) {
      const book = Object.hasOwn(BOOKS, ref?.book) ? BOOKS[ref.book] : undefined
      if (!book) errors.push(`${where}: unknown book "${ref?.book}"`)
      else {
        if (ref.edition !== book.edition) errors.push(`${where}: ${ref.book} must be edition ${book.edition}`)
        if (!Number.isInteger(ref.chapter) || ref.chapter < 1 || ref.chapter > book.chapters) {
          errors.push(`${where}: ${ref.book} has no chapter ${ref.chapter}`)
        }
      }
    }
    if (isList(lesson.read_in_book, `${where} read_in_book`, true)) {
      lesson.read_in_book.forEach((ref, i) => {
        const w = `${where} read_in_book ${i + 1}`
        const book = Object.hasOwn(BOOKS, ref?.book) ? BOOKS[ref.book] : undefined
        if (!book) errors.push(`${w}: unknown book "${ref?.book}"`)
        else {
          if (ref.edition !== book.edition) errors.push(`${w}: ${ref.book} must be edition ${book.edition}`)
          if (!Number.isInteger(ref.chapter) || ref.chapter < 1 || ref.chapter > book.chapters) {
            errors.push(`${w}: ${ref.book} has no chapter ${ref.chapter}`)
          }
        }
        if (typeof ref?.pages !== 'string' || ref.pages.trim() === '') errors.push(`${w}: pages is missing (write it as text, like "4–14")`)
        else if (HTML_TAG.test(ref.pages)) errors.push(`${w}: pages contains an HTML tag`)
        checkText(ref?.note, `${w} note`)
        if (typeof ref?.note === 'string' && ref.note.trim() !== '') {
          const words = ref.note.trim().split(/\s+/).length
          if (words > MAX_NOTE_WORDS) errors.push(`${w}: note has ${words} words; the limit is ${MAX_NOTE_WORDS}`)
          if (QUOTE_MARK.test(ref.note) || SINGLE_QUOTED.test(ref.note)) errors.push(`${w}: note must not contain quotation marks (never quote the book)`)
        }
      })
    }
    if (isList(lesson.key_terms, `${where} key_terms`)) {
      for (const t of lesson.key_terms) {
        checkText(t?.term, `${where} key term`)
        checkText(t?.meaning, `${where} key term "${t?.term}"`)
      }
    }
    for (const q of isList(lesson.quiz, `${where} quiz`) ? lesson.quiz : []) {
      const w = `question ${q.id}`
      claim(q.id, 'question', w)
      if (!q.id.startsWith(`${lesson.id}-`)) errors.push(`${w}: must start with its lesson "${lesson.id}-"`)
      checkVersion(q.version, w)
      checkFlag(q.retired, 'retired', w)
      versioned.set(q.id, [q.version, q.retired === true])
      checkDifficulty(q.difficulty, w)
      checkText(q.prompt, `${w} prompt`)
      checkOptions(q.id, q.options, w)
    }
    for (const t of isList(lesson.writing, `${where} writing`) ? lesson.writing : []) {
      const w = `writing task ${t.id}`
      claim(t.id, 'writing', w)
      if (!t.id.startsWith(`${lesson.id}-`)) errors.push(`${w}: must start with its lesson "${lesson.id}-"`)
      checkVersion(t.version, w)
      checkFlag(t.retired, 'retired', w)
      versioned.set(t.id, [t.version, t.retired === true])
      checkText(t.task, `${w} task`)
      checkText(t.model_answer, `${w} model answer`)
      if (!Array.isArray(t.checklist) || t.checklist.length === 0) errors.push(`${w}: checklist is empty`)
      t.checklist?.forEach((c, i) => checkText(c, `${w} checklist ${i + 1}`))
      if (t.hints !== undefined && (!Array.isArray(t.hints) || t.hints.length === 0)) errors.push(`${w}: hints must be a non-empty list, or left out`)
      if (Array.isArray(t.hints)) t.hints.forEach((h, i) => checkText(h, `${w} hint ${i + 1}`))
      if (t.own_problem !== undefined) {
        const o = t.own_problem as unknown
        if (typeof o !== 'object' || o === null || Array.isArray(o)) errors.push(`${w}: own_problem must be a block with a checklist`)
        else {
          const { checklist, hints, context_label } = o as { checklist?: unknown; hints?: unknown; context_label?: unknown }
          if (context_label !== undefined) checkText(context_label, `${w} own_problem context_label`)
          if (!Array.isArray(checklist) || checklist.length === 0) errors.push(`${w}: own_problem checklist is empty`)
          else checklist.forEach((c, i) => checkText(c, `${w} own_problem checklist ${i + 1}`))
          if (hints !== undefined && (!Array.isArray(hints) || hints.length === 0)) errors.push(`${w}: own_problem hints must be a non-empty list, or left out`)
          else if (Array.isArray(hints)) hints.forEach((h, i) => checkText(h, `${w} own_problem hint ${i + 1}`))
        }
      }
    }
  }

  for (const f of bundle.flaws) {
    const w = `flaw item ${f.id}`
    claim(f.id, 'flaw', w)
    checkVersion(f.version, w)
    checkFlag(f.retired, 'retired', w)
    versioned.set(f.id, [f.version, f.retired === true])
    checkDifficulty(f.difficulty, w)
    if (!lessonIds.has(f.lesson)) errors.push(`${w}: lesson "${f.lesson}" does not exist`)
    if (!SETTINGS.has(f.setting)) errors.push(`${w}: setting "${f.setting}" is not one of work, interview, daily, news`)
    checkText(f.argument, `${w} argument`)
    checkOptions(f.id, f.options, w)
  }

  const reg = opts.registry
  if (reg) {
    for (const id of reg.ids) {
      if (!seen.has(id)) errors.push(`released ID "${id}" is missing: retire it instead of deleting it`)
    }
    for (const [id, released] of Object.entries(reg.versions)) {
      const now = versioned.get(id)?.[0]
      if (typeof now === 'number' && now < released) {
        errors.push(`"${id}" is version ${now}, but version ${released} was released: versions only go up (old answers would count again)`)
      }
    }
    for (const id of reg.retired) {
      if (versioned.has(id) && !versioned.get(id)![1]) errors.push(`"${id}" was released as retired and can't come back: write a new item with a new ID`)
    }
  }

  return errors
}

/** The registry after releasing `bundle` on top of `prev`. */
export function registerRelease(bundle: ContentBundle, prev: Registry = { ids: [], versions: {}, retired: [] }): Registry {
  const versions = { ...prev.versions }
  const retired = new Set(prev.retired)
  const items = [
    ...bundle.lessons,
    ...bundle.lessons.flatMap((l) => [...l.quiz, ...l.writing]),
    ...bundle.flaws,
  ]
  for (const it of items) {
    versions[it.id] = Math.max(versions[it.id] ?? 0, it.version)
    if (it.retired) retired.add(it.id)
  }
  const sortedVersions = Object.fromEntries(Object.entries(versions).sort(([a], [b]) => (a < b ? -1 : 1)))
  return { ids: [...new Set([...prev.ids, ...allIds(bundle)])].sort(), versions: sortedVersions, retired: [...retired].sort() }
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
