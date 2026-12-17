import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadContent, loadRegistry } from '../../scripts/content-lib.ts'
import type { ContentBundle } from './types.ts'
import { registerRelease, validate } from './validate.ts'

const root = join(import.meta.dirname, '..', '..', 'content')
const real = loadContent(root)

/** A fresh copy of the real content to break on purpose. */
const copy = (): ContentBundle => structuredClone(real)

describe('real content', () => {
  it('passes every check, including the release registry', () => {
    expect(validate(real, { registry: loadRegistry(root) })).toEqual([])
  })

  it('has the same release hash for the same content', () => {
    expect(loadContent(root).content_release).toBe(real.content_release)
    expect(real.content_release).toMatch(/^[0-9a-f]{8}$/)
  })

  it('lists every lesson in a unit', () => {
    const listed = real.units.flatMap((u) => u.lessons)
    expect(real.lessons.map((l) => l.id).sort()).toEqual([...listed].sort())
  })

  it('includes at least one sound argument among the flaw items', () => {
    const sound = real.flaws.filter((f) => f.options.some((o) => o.correct && /^No flaw/.test(o.text)))
    expect(sound.length).toBeGreaterThan(0)
  })
})

describe('the validator catches', () => {
  const firstQuestion = (b: ContentBundle) => b.lessons[0].quiz[0]


  describe('read_in_book', () => {
    const ref = () => ({ book: 'beyond-feelings' as const, edition: 9, chapter: 1, pages: '4–14', note: 'Look for one idea.' })
    const check = (change: (r: Record<string, unknown>) => void) => {
      const b = copy()
      const r: Record<string, unknown> = { ...ref() }
      change(r)
      b.lessons[0].read_in_book = [r as unknown as ReturnType<typeof ref>]
      return validate(b).join('\n')
    }

    it('accepts a good pointer', () => {
      expect(check(() => {})).toBe('')
    })
    it('an unknown book', () => expect(check((r) => (r.book = 'toString'))).toMatch(/read_in_book 1: unknown book/))
    it('a missing field', () => {
      expect(check((r) => delete r.pages)).toMatch(/pages is missing/)
      expect(check((r) => delete r.note)).toMatch(/note: text is missing/)
      expect(check((r) => delete r.edition)).toMatch(/must be edition 9/)
      expect(check((r) => delete r.chapter)).toMatch(/has no chapter/)
    })
    it('a note over 30 words', () => {
      expect(check((r) => (r.note = Array(31).fill('word').join(' ')))).toMatch(/31 words/)
      expect(check((r) => (r.note = Array(30).fill('word').join(' ')))).toBe('')
    })
    it('quotation marks in a note', () => {
      expect(check((r) => (r.note = 'Look for "the idea".'))).toMatch(/quotation marks/)
      expect(check((r) => (r.note = 'Look for \u201Cthe idea\u201D.'))).toMatch(/quotation marks/)
      expect(check((r) => (r.note = "Look at the author's idea."))).toBe('')
    })
    it('single quotation marks in a note', () => {
      expect(check((r) => (r.note = "Look for 'the idea'."))).toMatch(/quotation marks/)
      expect(check((r) => (r.note = 'Look for \u2018the idea\u2019.'))).toMatch(/quotation marks/)
      expect(check((r) => (r.note = "Look for 'don't skip this'."))).toMatch(/quotation marks/)
      expect(check((r) => (r.note = 'Look for \u2018don\u2019t skip this\u2019.'))).toMatch(/quotation marks/)
      expect(check((r) => (r.note = "Look for 'don't skip this'"))).toMatch(/quotation marks/)
      expect(check((r) => (r.note = "Look for 'the\nidea'."))).toMatch(/quotation marks/)
    })
    it('accepted limit: a closing quote glued to a letter is not caught', () => {
      expect(check((r) => (r.note = 'Compare \u2018idea\u2019s meaning.'))).toBe('')
    })
    it('apostrophes in a note are allowed', () => {
      expect(check((r) => (r.note = "Don't skip the author's idea or the dogs' bowls."))).toBe('')
      expect(check((r) => (r.note = 'Don\u2019t skip the author\u2019s idea.'))).toBe('')
      expect(check((r) => (r.note = "Read the author's claim."))).toBe('')
      expect(check((r) => (r.note = "Don't stop here."))).toBe('')
      expect(check((r) => (r.note = "Study '90s music and today's artists' influences."))).toBe('')
    })
    it('HTML in pages', () => {
      expect(check((r) => (r.pages = '<script>alert(1)</script>'))).toMatch(/pages contains an HTML tag/)
    })
    it('a list that is not a list', () => {
      const b = copy()
      ;(b.lessons[0] as unknown as Record<string, unknown>).read_in_book = 'x'
      expect(validate(b).join('\n')).toMatch(/read_in_book must be a list/)
    })
  })
  it('two correct options', () => {
    const b = copy()
    firstQuestion(b).options.forEach((o) => (o.correct = true))
    expect(validate(b).join('\n')).toMatch(/exactly 1 correct option/)
  })

  it('no correct option', () => {
    const b = copy()
    firstQuestion(b).options.forEach((o) => delete o.correct)
    expect(validate(b).join('\n')).toMatch(/exactly 1 correct option, has 0/)
  })

  it('an option without a "why"', () => {
    const b = copy()
    firstQuestion(b).options[1].why = ''
    expect(validate(b).join('\n')).toMatch(/option 2 why: text is missing/)
  })

  it('an empty hint list or an empty hint', () => {
    const b = copy()
    const task = b.lessons[0].writing[0]
    task.hints = []
    expect(validate(b).join('\n')).toMatch(/hints must be a non-empty list/)
    task.hints = ['']
    expect(validate(b).join('\n')).toMatch(/hint 1: text is missing/)
  })

  it('a duplicate ID', () => {
    const b = copy()
    b.lessons[0].quiz.push(structuredClone(firstQuestion(b)))
    expect(validate(b).join('\n')).toMatch(/duplicate ID/)
  })

  it('an option ID that does not belong to its question', () => {
    const b = copy()
    const q = firstQuestion(b)
    q.options[0].id = `${b.lessons[0].id}-q9-a`
    expect(validate(b).join('\n')).toContain(`must be "${q.id}-" plus one letter`)
  })

  it('a bad ID pattern', () => {
    const b = copy()
    b.flaws[0].id = 'flaw-1'
    expect(validate(b).join('\n')).toMatch(/flaw ID "flaw-1" does not match/)
  })

  it('a link to a lesson that does not exist', () => {
    const b = copy()
    b.flaws[0].lesson = 'u1-99'
    expect(validate(b).join('\n')).toMatch(/lesson "u1-99" does not exist/)
  })

  it('a wrong edition or chapter', () => {
    const b = copy()
    b.lessons[0].based_on = [{ book: 'beyond-feelings', edition: 8, chapter: 25 }]
    const text = validate(b).join('\n')
    expect(text).toMatch(/must be edition 9/)
    expect(text).toMatch(/has no chapter 25/)
  })

  it('HTML in content', () => {
    const b = copy()
    b.lessons[0].body += '\n<script>alert(1)</script>'
    expect(validate(b).join('\n')).toMatch(/contains an HTML tag/)
  })

  it('a released ID that was deleted instead of retired', () => {
    const b = copy()
    const registry = registerRelease(b)
    const removed = b.lessons[0].quiz.pop()!
    expect(validate(b, { registry }).join('\n')).toContain(`released ID "${removed.id}" is missing`)
  })

  it('accepts a retired item that is still present', () => {
    const b = copy()
    const registry = registerRelease(b)
    b.lessons[0].quiz[2].retired = true
    expect(validate(b, { registry })).toEqual([])
  })

  it('the retired public ID u4-03-q2 used again', () => {
    const b = copy()
    const lesson = b.lessons.find((l) => l.id === 'u4-03')!
    lesson.quiz[lesson.quiz.length - 1].id = 'u4-03-q2'
    expect(validate(b, { registry: loadRegistry(root) }).join('\n')).toMatch(/can't come back/)
  })

  it('a version that goes down after release', () => {
    const b = copy()
    b.lessons[0].quiz[0].version = 2
    const registry = registerRelease(b)
    b.lessons[0].quiz[0].version = 1
    expect(validate(b, { registry }).join('\n')).toMatch(/versions only go up/)
  })

  it('a retired item brought back', () => {
    const b = copy()
    b.lessons[0].quiz[0].retired = true
    const registry = registerRelease(b)
    delete b.lessons[0].quiz[0].retired
    expect(validate(b, { registry }).join('\n')).toMatch(/can't come back/)
  })

  it('"correct" written as text instead of true/false', () => {
    const b = copy()
    ;(firstQuestion(b).options[1] as unknown as { correct: string }).correct = 'false'
    expect(validate(b).join('\n')).toMatch(/"correct" must be true or false/)
  })

  it('a list field that is not a list', () => {
    const b = copy()
    ;(b.lessons[0] as unknown as { key_terms: null }).key_terms = null
    expect(validate(b).join('\n')).toMatch(/key_terms must be a list/)
  })

  it('a book name that is not a real book', () => {
    const b = copy()
    ;(b.lessons[0].based_on[0] as unknown as { book: string }).book = 'toString'
    expect(validate(b).join('\n')).toMatch(/unknown book "toString"/)
  })

  it('a retired option', () => {
    const b = copy()
    ;(firstQuestion(b).options[1] as unknown as { retired: boolean }).retired = true
    expect(validate(b).join('\n')).toMatch(/options can't be retired/)
  })

  it('a retired lesson still listed in a unit', () => {
    const b = copy()
    b.lessons[0].retired = true
    expect(validate(b).join('\n')).toMatch(/which is retired/)
  })
})

describe('own_problem block', () => {
  const task = (b: ContentBundle) => b.lessons.flatMap((l) => l.writing).find((t) => t.id === 'u4-08-w1')!
  const check = (change: (t: ReturnType<typeof task>) => void) => {
    const b = copy()
    change(task(b))
    return validate(b).join('\n')
  }
  it('is on u4-08-w1 with six general checks and no version raise', () => {
    expect(task(real).own_problem?.checklist).toHaveLength(6)
    expect(task(real).version).toBe(2)
  })
  it('is on u5-04-w1 with general wording only: no names, numbers or facts from its case', () => {
    const u5 = real.lessons.flatMap((l) => l.writing).find((t) => t.id === 'u5-04-w1')!
    expect(u5.own_problem?.checklist.length).toBeGreaterThan(0)
    const text = JSON.stringify(u5.own_problem)
    expect(text).not.toMatch(/\d/)
    expect(text).not.toMatch(/farah|ticket|commute|home|complain|interview|support job|senior/i)
  })
  it('accepts a valid block', () => {
    expect(check((t) => (t.own_problem = { checklist: ['Does it answer?'], hints: ['Start small.'] }))).toBe('')
  })
  it('an empty checklist', () => {
    expect(check((t) => (t.own_problem = { checklist: [] }))).toMatch(/own_problem checklist is empty/)
  })
  it('a wrong type', () => {
    expect(check((t) => (t.own_problem = 'nope' as never))).toMatch(/own_problem must be a block/)
    expect(check((t) => (t.own_problem = { checklist: 'x' } as never))).toMatch(/own_problem checklist is empty/)
    expect(check((t) => (t.own_problem = { checklist: [3] } as never))).toMatch(/own_problem checklist 1: text is missing/)
    expect(check((t) => (t.own_problem = { checklist: ['ok'], hints: [] }))).toMatch(/own_problem hints must be a non-empty list/)
    expect(check((t) => (t.own_problem = { checklist: ['<b>x</b>'] }))).toMatch(/HTML tag/)
  })
})
