import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import type { FlawItem } from '../content/types.ts'
import { flawsFor, lessonSections, pages, slug, splitBody } from './toc.ts'

const real = loadContent(join(import.meta.dirname, '..', '..', 'content'))

describe('sections', () => {
  it('turns heading text into a safe id part', () => {
    expect(slug('The swap test')).toBe('the-swap-test')
    expect(slug('**Worked** example!')).toBe('worked-example')
  })

  it('splits a lesson body at its "## " headings and keeps all the text', () => {
    const body = 'Intro line.\n\n## The idea\n\nA.\n\n### Small heading\n\nB.\n\n## Worked *example*\n\nC.\n'
    const parts = splitBody('x', body)
    expect(parts.map((p) => [p.id, p.label])).toEqual([
      ['x-the-idea', 'The idea'],
      ['x-worked-example', 'Worked example'],
    ])
    expect(parts[0].markdown).toBe('Intro line.\n\n## The idea\n\nA.\n\n### Small heading\n\nB.')
    expect(parts[1].markdown).toBe('## Worked *example*\n\nC.')
  })

  it('keeps a body with no headings as one section', () => {
    expect(splitBody('x', 'Just text.\n')).toEqual([{ id: 'x-lesson', label: 'Lesson', kind: 'text', markdown: 'Just text.' }])
  })

  it('puts Quiz and Writing task after the text sections', () => {
    const lesson = real.lessons[0]
    const kinds = lessonSections(lesson).map((s) => s.kind)
    expect(kinds.slice(-2)).toEqual(['quiz', 'writing'])
    expect(kinds.slice(0, -2).every((k) => k === 'text')).toBe(true)
  })

  it('loses no lesson text when splitting', () => {
    for (const lesson of real.lessons) {
      const joined = splitBody(lesson.id, lesson.body).map((s) => s.markdown).join('\n\n')
      expect(joined.replace(/\s+/g, ' ')).toBe(lesson.body.trim().replace(/\s+/g, ' '))
    }
  })

  it('does not split at "## " lines inside a fenced code block', () => {
    const body = '## Example\n\n```\n## not a heading\n```\n\n~~~md\n## nor this\n~~~\n\n## Next\n\nText.'
    const parts = splitBody('x', body)
    expect(parts.map((p) => p.label)).toEqual(['Example', 'Next'])
    expect(parts[0].markdown).toContain('## not a heading')
    expect(parts[0].markdown).toContain('## nor this')
  })

  it('closes a code block only on a matching fence at least as long', () => {
    const body = '## Example\n\n````\n```\n## inside\n```js\n## still inside\n````\n\n## Next\n\nText.'
    const parts = splitBody('x', body)
    expect(parts.map((p) => p.label)).toEqual(['Example', 'Next'])
    expect(parts[0].markdown).toContain('## still inside')
  })

  it('does not treat a backtick line with a backtick in its info text as a fence', () => {
    const parts = splitBody('x', '## One\n\n```a`b\n\n## Two\n\nText.')
    expect(parts.map((p) => p.label)).toEqual(['One', 'Two'])
  })

  it('makes ids unique when headings repeat or match Quiz and Writing task', () => {
    const lesson = structuredClone(real.lessons[0])
    lesson.body = '## Quiz\n\nA.\n\n## Note\n\nB.\n\n## Note\n\nC.\n\n## Writing\n\nD.'
    const ids = lessonSections(lesson).map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain(`${lesson.id}-note-2`)
  })

  it('gives no two sections the same id', () => {
    const ids = real.lessons.flatMap((l) => lessonSections(l).map((s) => s.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('adds Spot the flaw last, only when the lesson has live flaw items', () => {
    const lesson = real.lessons.find((l) => real.flaws.some((f) => f.lesson === l.id && !f.retired))!
    const withFlaws = lessonSections(lesson, real.flaws)
    expect(withFlaws.at(-1)).toMatchObject({ kind: 'flaws', label: 'Spot the flaw' })
    expect(lessonSections(lesson, []).some((s) => s.kind === 'flaws')).toBe(false)
    const retired = real.flaws.map((f) => ({ ...f, retired: true }))
    expect(lessonSections(lesson, retired).some((s) => s.kind === 'flaws')).toBe(false)
  })

  it('gives each lesson only its own live flaw items', () => {
    const [a, b] = real.lessons
    const item = (id: string, lesson: string, retired = false) => ({ ...real.flaws[0], id, lesson, retired }) as FlawItem
    const flaws = [item('f-a1', a.id), item('f-b1', b.id), item('f-a2', a.id), item('f-a3', a.id, true), item('f-b2', b.id, true)]
    expect(flawsFor(a, flaws).map((f) => f.id)).toEqual(['f-a1', 'f-a2'])
    expect(flawsFor(b, flaws).map((f) => f.id)).toEqual(['f-b1'])
    expect(flawsFor(a, [item('f-a3', a.id, true)])).toEqual([])
  })

  it('shows no Spot the flaw section for a lesson with no live items, and puts it last otherwise', () => {
    const [a, b] = real.lessons
    const item = (id: string, lesson: string) => ({ ...real.flaws[0], id, lesson, retired: false }) as FlawItem
    const flaws = [item('f-a1', a.id)]
    expect(lessonSections(b, flaws).some((s) => s.kind === 'flaws')).toBe(false)
    const kinds = lessonSections(a, flaws).map((s) => s.kind)
    expect(kinds.filter((k) => k === 'flaws')).toHaveLength(1)
    expect(kinds.at(-1)).toBe('flaws')
    expect(kinds.slice(-3)).toEqual(['quiz', 'writing', 'flaws'])
  })

  it('makes one screen per lesson', () => {
    expect(pages(real.lessons).map((p) => p.id)).toEqual(real.lessons.map((l) => l.id))
  })
})

describe('pages with an extra screen', () => {
  it('puts the extra screen after the lessons, and adds nothing without one', () => {
    const lessons = real.lessons.slice(0, 2)
    expect(pages(lessons).map((p) => p.id)).toEqual(lessons.map((l) => l.id))
    expect(pages(lessons, { id: 'extra-x', label: 'Extra X' }).at(-1)).toEqual({ id: 'extra-x', label: 'Extra X' })
    expect(pages(lessons, { id: 'extra-x', label: 'Extra X' })).toHaveLength(3)
  })
})
