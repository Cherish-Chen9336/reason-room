import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import { headingId, lessonSections, slug } from './toc.ts'

const real = loadContent(join(import.meta.dirname, '..', '..', 'content'))

describe('table of contents', () => {
  it('turns heading text into a safe id part', () => {
    expect(slug('The swap test')).toBe('the-swap-test')
    expect(slug('**Worked** example!')).toBe('worked-example')
  })

  it('lists each lesson heading, then Quiz and Writing task, with page-unique ids', () => {
    const lesson = structuredClone(real.lessons[0])
    lesson.body = '## The idea\n\ntext\n\n## Worked *example*\n\n### Not listed\n'
    expect(lessonSections(lesson)).toEqual([
      { id: headingId(lesson.id, 'The idea'), label: 'The idea' },
      { id: headingId(lesson.id, 'Worked example'), label: 'Worked example' },
      { id: `${lesson.id}-quiz`, label: 'Quiz' },
      { id: `${lesson.id}-writing`, label: 'Writing task' },
    ])
  })

  it('gives no two sections on the page the same id', () => {
    const ids = real.lessons.flatMap((l) => [l.id, ...lessonSections(l).map((s) => s.id)])
    expect(new Set(ids).size).toBe(ids.length)
  })
})
