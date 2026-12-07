import { describe, expect, it } from 'vitest'
import { flawIndex, flawLabel } from './flawIndex.ts'

const lessons = [
  { id: 'a', title: 'Lesson A' },
  { id: 'b', title: 'Lesson B' },
  { id: 'c', title: 'Lesson C' },
]
const flaw = (id: string, lesson: string, argument: string) => ({ id, lesson, argument })

describe('flawIndex', () => {
  it('groups items in lesson order, not item order', () => {
    const g = flawIndex(lessons, [flaw('f1', 'c', 'One two'), flaw('f2', 'a', 'Three four'), flaw('f3', 'c', 'Five six')])
    expect(g.map((x) => [x.title, x.items.map((i) => i.id)])).toEqual([
      ['Lesson A', ['f2']],
      ['Lesson C', ['f1', 'f3']],
    ])
  })

  it('skips lessons with no items', () => {
    const g = flawIndex(lessons, [flaw('f1', 'b', 'Hello there')])
    expect(g.map((x) => x.lessonId)).toEqual(['b'])
  })
})

describe('flawLabel', () => {
  it('keeps 8 words and marks a cut with an ellipsis', () => {
    expect(flawLabel('one two three four five six seven eight nine ten')).toBe('one two three four five six seven eight…')
  })

  it('adds no ellipsis when the argument is 8 words or fewer', () => {
    expect(flawLabel('one two three four five six seven eight')).toBe('one two three four five six seven eight')
  })

  it('removes quotation marks', () => {
    expect(flawLabel('He said "trust me" and “left” now')).toBe('He said trust me and left now')
  })

  it('removes straight single quotation marks', () => {
    expect(flawLabel("He said 'Trust me' today")).toBe('He said Trust me today')
  })

  it('removes curly single quotation marks', () => {
    expect(flawLabel('He said ‘Trust me’ today')).toBe('He said Trust me today')
  })

  it('keeps apostrophes inside words', () => {
    expect(flawLabel("Don't trust the author's word")).toBe("Don't trust the author's word")
  })

  it('keeps a plural possessive apostrophe', () => {
    expect(flawLabel("the authors' view")).toBe("the authors' view")
    expect(flawLabel('the dogs’ bowls')).toBe('the dogs’ bowls')
  })

  it('still strips quotes around a quoted phrase', () => {
    expect(flawLabel("'Trust me'")).toBe('Trust me')
    expect(flawLabel("'dogs' bark")).toBe('dogs bark')
  })

  it("keeps apostrophes in don't and author's", () => {
    expect(flawLabel("don't")).toBe("don't")
    expect(flawLabel("author's")).toBe("author's")
  })

  it('removes a word that is only an apostrophe', () => {
    expect(flawLabel("one ' two")).toBe('one two')
    expect(flawLabel("'")).toBe('')
  })

  it('works with a two-line argument', () => {
    expect(flawLabel('First line here\nsecond line goes on and on')).toBe('First line here second line goes on and…')
  })
})
