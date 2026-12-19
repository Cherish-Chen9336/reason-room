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

describe('lesson kind: review', () => {
  const reviewOf = (b: ContentBundle) => b.lessons.find((l) => l.id === 'u6-01')!
  const check = (change: (b: ContentBundle) => void) => {
    const b = copy()
    change(b)
    return validate(b).join('\n')
  }

  it('is set on the final review only, and the real content passes', () => {
    expect(real.lessons.filter((l) => l.kind === 'review').map((l) => l.id)).toEqual(['u6-01'])
    expect(real.lessons.find((l) => l.id === 'u6-01')!.quiz).toEqual([])
    expect(validate(real, { registry: loadRegistry(root) })).toEqual([])
  })

  it('accepts an ordinary lesson with no kind', () => {
    expect(real.lessons.filter((l) => l.kind === undefined).length).toBe(real.lessons.length - 1)
  })

  it('refuses any other kind', () => {
    expect(check((b) => ((reviewOf(b) as unknown as { kind: string }).kind = 'exam'))).toMatch(/lesson u6-01: kind must be "review"/)
    expect(check((b) => ((b.lessons[0] as unknown as { kind: string }).kind = 'Review'))).toMatch(/lesson u1-01: kind must be "review"/)
    expect(check((b) => ((b.lessons[0] as unknown as { kind: null }).kind = null))).toMatch(/kind must be "review"/)
  })

  it('refuses a review with a quiz', () => {
    expect(check((b) => reviewOf(b).quiz.push(structuredClone(b.lessons[0].quiz[0])))).toMatch(/u6-01: a review lesson has no quiz/)
  })

  it('refuses a review with no live flaw item', () => {
    expect(check((b) => b.flaws.filter((f) => f.lesson === 'u6-01').forEach((f) => (f.retired = true)))).toMatch(/u6-01: a review lesson needs at least one live flaw item/)
    expect(check((b) => b.flaws.forEach((f) => f.lesson === 'u6-01' && (f.lesson = 'u5-04')))).toMatch(/needs at least one live flaw item/)
    // One live item is enough.
    expect(check((b) => b.flaws.filter((f) => f.lesson === 'u6-01').slice(1).forEach((f) => (f.retired = true)))).toBe('')
  })

  it('refuses a review with no live writing task', () => {
    expect(check((b) => reviewOf(b).writing.forEach((t) => (t.retired = true)))).toMatch(/u6-01: a review lesson needs at least one live writing task/)
    expect(check((b) => (reviewOf(b).writing = []))).toMatch(/needs at least one live writing task/)
    expect(check((b) => reviewOf(b).writing.slice(1).forEach((t) => (t.retired = true)))).toBe('')
  })

  it('does not ask a retired review for anything', () => {
    const b = copy()
    const r = reviewOf(b)
    r.retired = true
    b.units.forEach((u) => (u.lessons = u.lessons.filter((id) => id !== r.id)))
    b.flaws.filter((f) => f.lesson === r.id).forEach((f) => (f.retired = true))
    r.writing.forEach((t) => (t.retired = true))
    expect(validate(b).join('\n')).toBe('')
  })

  it('asks for the same from an ordinary lesson turned into a review', () => {
    // u1-01 has a quiz and no mixed items of its own: three rules break at once.
    const text = check((b) => ((b.lessons[0] as unknown as { kind: string }).kind = 'review'))
    expect(text).toMatch(/u1-01: a review lesson has no quiz/)
  })
})

describe('the final review: its twelve mixed arguments', () => {
  const items = real.flaws.filter((f) => f.lesson === 'u6-01')
  const titles = real.lessons.map((l) => l.title)
  const correct = (f: (typeof items)[number]) => f.options.find((o) => o.correct)!
  const isSound = (f: (typeof items)[number]) => /^No flaw/.test(correct(f).text)

  it('are twelve live items with IDs f-u6-001 to f-u6-012, three options each', () => {
    expect(items.map((f) => f.id)).toEqual(Array.from({ length: 12 }, (_, i) => `f-u6-${String(i + 1).padStart(3, '0')}`))
    expect(items.every((f) => !f.retired && f.version === 1 && f.options.length === 3)).toBe(true)
  })

  it('are seven flawed and five sound, in a mixed order', () => {
    expect(items.filter(isSound)).toHaveLength(5)
    expect(items.filter((f) => !isSound(f))).toHaveLength(7)
    // No three in a row of one kind.
    const kinds = items.map(isSound)
    for (let i = 2; i < kinds.length; i++) expect(kinds[i] === kinds[i - 1] && kinds[i] === kinds[i - 2]).toBe(false)
  })

  it('use all four settings at least twice, and difficulty 2 or 3', () => {
    for (const setting of ['work', 'interview', 'daily', 'news']) expect(items.filter((f) => f.setting === setting).length).toBeGreaterThanOrEqual(2)
    expect(items.every((f) => f.difficulty === 2 || f.difficulty === 3)).toBe(true)
  })

  it('offer a "No flaw" option in every flawed item, and none as a wrong option in a sound one', () => {
    for (const f of items) {
      const noFlaw = f.options.filter((o) => /^No flaw: /.test(o.text))
      expect(noFlaw, f.id).toHaveLength(1)
      expect(noFlaw[0].correct === true, f.id).toBe(isSound(f))
    }
  })

  it('end the right "why" with the title of the lesson to go back to', () => {
    for (const f of items) {
      const why = correct(f).why
      const title = titles.find((t) => why.endsWith(` ${t}`))
      expect(title, f.id).toBeTruthy()
      expect(why, f.id).toMatch(/Go back to /)
    }
  })

  it('do not make the right option the longest too often, and make it the shortest at least twice', () => {
    let longest = 0
    let shortest = 0
    for (const f of items) {
      const lens = f.options.map((o) => o.text.length)
      const right = correct(f).text.length
      expect(new Set(lens).size, `${f.id}: two options have the same length`).toBe(3)
      if (right === Math.max(...lens)) longest++
      if (right === Math.min(...lens)) shortest++
    }
    expect(longest).toBeLessThanOrEqual(5)
    expect(shortest).toBeGreaterThanOrEqual(2)
  })

  it('keep "No flaw" about the same length whether it is right or wrong', () => {
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
    const noFlaw = items.map((f) => ({ right: isSound(f), len: f.options.find((o) => /^No flaw/.test(o.text))!.text.length }))
    const diff = Math.abs(avg(noFlaw.filter((n) => n.right).map((n) => n.len)) - avg(noFlaw.filter((n) => !n.right).map((n) => n.len)))
    expect(diff).toBeLessThanOrEqual(12)
  })

  it('put the right option in each place a, b and c three to five times, never three in a row in the same place', () => {
    const places = items.map((f) => f.options.findIndex((o) => o.correct))
    for (const p of [0, 1, 2]) {
      const n = places.filter((x) => x === p).length
      expect(n).toBeGreaterThanOrEqual(3)
      expect(n).toBeLessThanOrEqual(5)
    }
    for (let i = 2; i < places.length; i++) expect(places[i] === places[i - 1] && places[i] === places[i - 2]).toBe(false)
  })

  it('every option explains itself, and the item IDs of the options follow their order', () => {
    for (const f of items) {
      expect(f.options.map((o) => o.id)).toEqual(['a', 'b', 'c'].map((l) => `${f.id}-${l}`))
      expect(f.options.every((o) => o.why.trim().length > 20)).toBe(true)
    }
  })

  it('do not use the names of the error types in the lesson text', () => {
    const body = real.lessons.find((l) => l.id === 'u6-01')!.body.toLowerCase()
    for (const term of ['straw man', 'hasty', 'false dilemma', 'order trap', 'generalization', 'oversimpl', 'double standard', 'non sequitur', 'false analogy']) {
      expect(body).not.toContain(term)
    }
  })
})

describe('the final review: its two writing tasks', () => {
  const tasks = real.lessons.find((l) => l.id === 'u6-01')!.writing
  const words = (t: string) => t.trim().split(/\s+/).length

  it('are u6-01-w1 and u6-01-w2, each with a model answer, a checklist and hints', () => {
    expect(tasks.map((t) => t.id)).toEqual(['u6-01-w1', 'u6-01-w2'])
    for (const t of tasks) {
      expect(t.version).toBe(1)
      expect(t.checklist.length).toBeGreaterThanOrEqual(6)
      expect(t.hints!.length).toBeGreaterThanOrEqual(5)
    }
  })

  it('have model answers of about the asked length', () => {
    expect(words(tasks[0].model_answer)).toBeGreaterThanOrEqual(150)
    expect(words(tasks[0].model_answer)).toBeLessThanOrEqual(200)
    expect(words(tasks[1].model_answer)).toBeGreaterThanOrEqual(200)
    expect(words(tasks[1].model_answer)).toBeLessThanOrEqual(250)
  })

  it('only u6-01-w2 has an own-problem block, and it holds no names, numbers or facts from its case', () => {
    expect(tasks[0].own_problem).toBeUndefined()
    const block = tasks[1].own_problem!
    expect(block.checklist.length).toBeGreaterThan(0)
    const text = JSON.stringify(block)
    expect(text).not.toMatch(/\d/)
    expect(text).not.toMatch(/ashby|dog|lead\b|park|vet\b|keeper|poll|complaint|walkers|pond|council|child|saturday/i)
  })

  it('take their numbers from the task text, so changing one fact breaks the test', () => {
    const nums = (text: string, re: RegExp) => {
      const m = re.exec(text.replace(/\s+/g, ' '))
      expect(m, String(re)).not.toBeNull()
      return m!.slice(1).map(Number)
    }
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
    // u6-01-w1: the counts are in the task; the model quotes their averages and the share.
    const served = nums(tasks[0].task, /pantry served (\d+), (\d+), (\d+) and (\d+) people/)
    const left = nums(tasks[0].task, /before they were served: (\d+), (\d+), (\d+) and (\d+)\./)
    expect(nums(tasks[0].task, /Four volunteers can work evenings, and one of them is away for (\d+) of the (\d+) weeks/)).toEqual([3, 8])
    expect(nums(tasks[0].task, /Would you come on a Thursday evening\?" (\d+) of the (\d+) people who answered said yes/)).toEqual([46, 60])
    expect(nums(tasks[0].task, /needs (\d+) volunteers/)).toEqual([3])
    const m1 = tasks[0].model_answer.replace(/\s+/g, ' ')
    expect(m1).toContain(`an average of ${avg(left)} people joined`)
    expect(m1).toContain(`next to ${avg(served)} who were served`)
    expect(m1).toContain(`about 1 in ${Math.round((avg(served) + avg(left)) / avg(left))} of those who came`)
    expect(avg(left) / (avg(served) + avg(left))).toBeCloseTo(1 / 9, 10)
    expect(m1).toContain('46 yes answers out of 60')
    expect(m1).toContain('for 3 of the 8 weeks only 3 volunteers are free')
    // u6-01-w2: the counts are in the task; the model quotes them.
    const [dogs, off] = nums(tasks[1].task, /I counted (\d+) dogs in the park\. (\d+) were off the lead/)
    const [all, offLead, onLead] = nums(tasks[1].task, /lists (\d+) complaints about dogs: (\d+) about dogs off the lead and (\d+) about dogs on the lead/)
    expect([dogs, off, all, offLead, onLead]).toEqual([40, 31, 9, 6, 3])
    expect(offLead + onLead).toBe(all)
    expect(nums(tasks[1].task, /last (\d+) months/)).toEqual([12])
    const m2 = tasks[1].model_answer.replace(/\s+/g, ' ')
    expect(m2).toContain(`${off} of the ${dogs} dogs`)
    expect(m2).toContain('Six of the nine complaints in 12 months')
    expect(m2).toMatch(/one morning/)
    expect(m2).toMatch(/cannot be compared as if they matched/)
  })

  it('give the model of u6-01-w2 a clear view on the issue, a level, and what moves it each way', () => {
    const m = tasks[1].model_answer.replace(/\s+/g, ' ')
    expect(m).toMatch(/whether the park should change its rule or keep it/)
    expect(m).toMatch(/My level is not enough yet/)
    expect(m).toMatch(/lean toward keeping the rule/)
    expect(m).toMatch(/lean toward changing it/)
    expect(tasks[1].task.replace(/\s+/g, ' ')).toMatch(/park rule today is that dogs must stay on the lead/)
  })
})

// ---------------------------------------------------------------------------
// Option wording: in the older units the right option must not stand
// out by length or by other wording. The first batch covers Units 1 and 2, the
// second Units 3, 4 and 5. A later batch adds its units by adding one entry to
// `reworded` below, with the "before" numbers measured on the starting commit
// of that batch.
// Number of sentence ends in a text. "Ms.", "Mr.", "Mrs." and "Dr." never end a sentence. "a.m." and
// "p.m." end a sentence only at the end of the text or before a capital letter.
const sentenceEnds = (s: string) =>
  (
    s
      .replace(/\b(Mr|Ms|Mrs|Dr)\./g, '$1')
      .replace(/\b([apAP])\.([mM])\.(?=\s+[a-z0-9])/g, '$1$2')
      .match(/[.!?](\s|$)/g) ?? []
  ).length

describe('sentence count for the option wording tests', () => {
  it('does not count titles and time abbreviations inside a sentence', () => {
    expect(sentenceEnds('Ms. Ward told you she wants the team at the call.')).toBe(1)
    expect(sentenceEnds('They open at 6 a.m. and sell more.')).toBe(1)
  })
  it('counts a time abbreviation that ends a sentence', () => {
    expect(sentenceEnds('We open at 6 a.m. Staff arrive earlier.')).toBe(2)
    expect(sentenceEnds('Staff arrive early. We open at 6 a.m.')).toBe(2)
  })
})

describe('option wording in the reworded units: no clue for the right answer', () => {
  type Opt = { text: string; why: string; correct?: boolean }
  type Item = { id: string; lesson: string; kind: 'quiz' | 'flaw'; options: Opt[] }
  const reworded: {
    units: number[]
    // Share of wrong options with an absolute word, measured before the change (34 of 170).
    absoluteWrongBefore: number
    gapBefore: Record<string, number>
    // Mean length gap of "No flaw" options, right minus wrong, before the change.
    noFlawGapBefore: number
  }[] = [
    {
      units: [1, 2],
      absoluteWrongBefore: 0.2,
      // Gap before the change, in points, between the share of right and the share of wrong options with
      // each clue (measured on the starting commit of the batch, size only).
      gapBefore: {
        multi: 18.24,
        example: 11.76,
        contrast: 1.76,
        reason: 21.18,
        absolute: 3.53,
        hedge: 2.35,
        commaAs: 0,
        commaAnd: 19.41,
        without: 0.59,
        anyWord: 1.18,
        givenThat: 0,
        just: 0.59,
      },
      noFlawGapBefore: 29.5,
    },
    {
      units: [3, 4, 5],
      // 41 of 172 wrong options before the change.
      absoluteWrongBefore: 0.2384,
      gapBefore: {
        multi: 15.12,
        example: 3.49,
        contrast: 18.02,
        reason: 15.12,
        absolute: 16.86,
        hedge: 5.23,
        commaAs: 1.16,
        commaAnd: 38.37,
        without: 0,
        anyWord: 1.16,
        givenThat: 0,
        just: 0.58,
      },
      noFlawGapBefore: 49.6,
    },
  ]
  const unitOf = (lesson: string) => Number(lesson.slice(1, lesson.indexOf('-')))
  const itemsOf = (units: number[]): Item[] => [
    ...real.lessons
      .filter((l) => units.includes(unitOf(l.id)))
      .flatMap((l) => l.quiz.filter((q) => !q.retired).map((q) => ({ id: q.id, lesson: l.id, kind: 'quiz' as const, options: q.options }))),
    ...real.flaws.filter((f) => !f.retired && units.includes(unitOf(f.lesson))).map((f) => ({ id: f.id, lesson: f.lesson, kind: 'flaw' as const, options: f.options })),
  ]
  const right = (i: Item) => i.options.find((o) => o.correct)!
  const rank = (i: Item) => {
    const len = i.options.map((o) => o.text.length)
    const r = right(i).text.length
    return r === Math.max(...len) ? 'longest' : r === Math.min(...len) ? 'shortest' : 'middle'
  }
  const features: Record<string, (s: string) => boolean> = {
    multi: (s) => sentenceEnds(s) > 1,
    example: (s) => /\b(for example|such as|e\.g\.)/i.test(s),
    contrast: (s) => /\b(but|rather|instead|although|yet)\b/i.test(s),
    reason: (s) => /\b(because|since|so)\b/i.test(s),
    absolute: (s) => /\b(always|never|all|every|everyone|nobody|only|completely)\b/i.test(s),
    hedge: (s) => /\b(may|might|probably|likely|usually|by itself|not always)\b/i.test(s),
    commaAs: (s) => /, as\b/i.test(s),
    commaAnd: (s) => /, and\b/i.test(s),
    without: (s) => /\bwithout\b/i.test(s),
    anyWord: (s) => /\b(any|anything|whatever)\b/i.test(s),
    givenThat: (s) => /\bgiven that\b/i.test(s),
    just: (s) => /\bjust\b/i.test(s),
  }
  const share = (opts: Opt[], f: (s: string) => boolean) => (100 * opts.filter((o) => f(o.text)).length) / opts.length

  for (const batch of reworded) {
    const label = `units ${batch.units.join(', ')}`
    const all = itemsOf(batch.units)

    it(`${label}: every unit has live items of both kinds, three options each`, () => {
      expect(all.length).toBeGreaterThan(0)
      for (const u of batch.units) for (const kind of ['quiz', 'flaw']) expect(all.filter((i) => unitOf(i.lesson) === u && i.kind === kind).length, `u${u} ${kind}`).toBeGreaterThan(0)
      expect(all.every((i) => i.options.length === 3)).toBe(true)
    })

    it(`${label}: the right option is the longest, middle and shortest about equally often, per unit and kind`, () => {
      for (const u of batch.units)
        for (const kind of ['quiz', 'flaw'] as const) {
          const group = all.filter((i) => unitOf(i.lesson) === u && i.kind === kind)
          const n = group.length
          for (const r of ['longest', 'middle', 'shortest']) {
            const count = group.filter((i) => rank(i) === r).length
            expect(count, `u${u} ${kind}: right option ${r} ${count} of ${n}`).toBeGreaterThanOrEqual(Math.floor(n / 3) - 1)
            expect(count, `u${u} ${kind}: right option ${r} ${count} of ${n}`).toBeLessThanOrEqual(Math.ceil(n / 3) + 1)
          }
          expect(group.filter((i) => rank(i) === 'longest').length / n, `u${u} ${kind} longest share`).toBeLessThanOrEqual(0.4)
          expect(group.filter((i) => rank(i) === 'shortest').length / n, `u${u} ${kind} shortest share`).toBeGreaterThanOrEqual(0.25)
        }
    })

    it(`${label}: no two options in one item have the same length`, () => {
      for (const i of all) expect(new Set(i.options.map((o) => o.text.length)).size, `${i.id}: two options have the same length`).toBe(3)
    })

    it(`${label}: in a lesson with three or more items, the right option is not the longest in all of them`, () => {
      const lessons = [...new Set(all.map((i) => i.lesson))]
      for (const l of lessons) {
        const group = all.filter((i) => i.lesson === l)
        if (group.length >= 3) expect(group.every((i) => rank(i) === 'longest'), `${l}: right option longest in every item`).toBe(false)
        for (const kind of ['quiz', 'flaw'] as const) {
          const same = group.filter((i) => i.kind === kind)
          if (same.length >= 3) expect(same.every((i) => rank(i) === 'longest'), `${l} ${kind}: right option longest in every item`).toBe(false)
        }
      }
    })

    it(`${label}: every option has a "why" of more than 20 characters`, () => {
      for (const i of all) for (const o of i.options) expect(o.why.trim().length, `${i.id}: why too short`).toBeGreaterThan(20)
    })

    it(`${label}: wrong options use absolute words no more often than before the change`, () => {
      const wrong = all.flatMap((i) => i.options.filter((o) => !o.correct))
      expect(wrong.filter((o) => features.absolute(o.text)).length / wrong.length).toBeLessThanOrEqual(batch.absoluteWrongBefore)
    })

    it(`${label}: no wording clue separates right options from wrong ones by more than 10 points, or by more than before`, () => {
      const rightOpts = all.map(right)
      const wrongOpts = all.flatMap((i) => i.options.filter((o) => !o.correct))
      for (const [name, f] of Object.entries(features)) {
        const gap = Math.abs(share(rightOpts, f) - share(wrongOpts, f))
        // At most 10 points, and no larger than before when it was smaller before (0.01 for rounding).
        expect(gap, `${name}: gap ${gap.toFixed(2)} points, before ${batch.gapBefore[name]}`).toBeLessThanOrEqual(Math.min(10, batch.gapBefore[name]) + 0.01)
      }
    })

    // A word or an opening is a clue when guessing from it is right far more often (or far less often) than a coin
    // flip. `hits` counts the items where "has it" matches "is right"; the better of the guess and its opposite counts.
    const noFlawOptions = () => all.filter((i) => i.kind === 'flaw').map((i) => i.options.find((o) => /^No flaw/.test(o.text))!)
    const bestGuess = (opts: Opt[], has: (o: Opt) => boolean) => {
      const hits = opts.filter((o) => has(o) === !!o.correct).length
      return Math.max(hits, opts.length - hits) / opts.length
    }

    it(`${label}: the word "and" in a "No flaw" option does not predict whether it is right in more than 60% of the Spot the flaw items`, () => {
      expect(bestGuess(noFlawOptions(), (o) => /\band\b/i.test(o.text))).toBeLessThanOrEqual(0.6)
    })

    it(`${label}: opening a "No flaw" option with "it" or "the speaker" does not predict whether it is right in more than 60% of the items`, () => {
      expect(bestGuess(noFlawOptions(), (o) => /^No flaw: (it|the speaker)\b/i.test(o.text))).toBeLessThanOrEqual(0.6)
    })

    it(`${label}: no word that is common in "No flaw" options predicts whether it is right in more than 60% of the items`, () => {
      const opts = noFlawOptions()
      // "check", "checks", "checked" and "checking" count as one word.
      const stem = (w: string) => (w.startsWith('check') ? 'check' : w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w)
      const words = opts.map((o) => new Set((o.text.toLowerCase().replace(/^no flaw:/, '').match(/[a-z']+/g) ?? []).map(stem)))
      const counts = new Map<string, number>()
      for (const set of words) for (const w of set) counts.set(w, (counts.get(w) ?? 0) + 1)
      for (const [w, n] of counts) {
        if (n < 8) continue
        const hits = opts.filter((o, k) => words[k].has(w) === !!o.correct).length
        expect(Math.max(hits, opts.length - hits) / opts.length, `"${w}" in ${n} options, guess right in ${hits} of ${opts.length}`).toBeLessThanOrEqual(0.6)
      }
    })

    it(`${label}: "No flaw" is about as long when it is right as when it is wrong`, () => {
      const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
      const noFlaw = all.filter((i) => i.kind === 'flaw').map((i) => i.options.find((o) => /^No flaw/.test(o.text))!)
      expect(noFlaw.length).toBe(all.filter((i) => i.kind === 'flaw').length)
      const gap = avg(noFlaw.filter((o) => o.correct).map((o) => o.text.length)) - avg(noFlaw.filter((o) => !o.correct).map((o) => o.text.length))
      expect(Math.abs(gap)).toBeLessThanOrEqual(15)
      expect(Math.abs(gap)).toBeLessThan(batch.noFlawGapBefore)
    })
  }

  // The clues are also checked over both batches together, because a learner meets Units 1 to 5 as one course.
  it('units 1 to 5 together: no word that is common in "No flaw" options predicts whether it is right in more than 60% of the items', () => {
    const opts = itemsOf([1, 2, 3, 4, 5])
      .filter((i) => i.kind === 'flaw')
      .map((i) => i.options.find((o) => /^No flaw/.test(o.text))!)
    const stem = (w: string) => (w.startsWith('check') ? 'check' : w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w)
    const words = opts.map((o) => new Set((o.text.toLowerCase().replace(/^no flaw:/, '').match(/[a-z']+/g) ?? []).map(stem)))
    const counts = new Map<string, number>()
    for (const set of words) for (const w of set) counts.set(w, (counts.get(w) ?? 0) + 1)
    for (const [w, n] of counts) {
      if (n < 8) continue
      const hits = opts.filter((o, k) => words[k].has(w) === !!o.correct).length
      expect(Math.max(hits, opts.length - hits) / opts.length, `"${w}" in ${n} options, guess right in ${hits} of ${opts.length}`).toBeLessThanOrEqual(0.6)
    }
    // "so" is counted even when it is in fewer than 8 options, because it was a lopsided word in an earlier version.
    const hasSo = (o: { text: string }) => /\bso\b/i.test(o.text)
    const soHits = opts.filter((o) => hasSo(o) === !!o.correct).length
    expect(Math.max(soHits, opts.length - soHits) / opts.length, '"so" in "No flaw" options').toBeLessThanOrEqual(0.6)
  })
})
