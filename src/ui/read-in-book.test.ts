import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ReadInBookBox } from './ReadInBook.tsx'

describe('Read in the book box', () => {
  it('shows book, edition, chapter, pages, and the note', () => {
    const html = renderToStaticMarkup(
      createElement(ReadInBookBox, { refs: [{ book: 'beyond-feelings', edition: 9, chapter: 5, pages: '59–61', note: 'Look at one idea.' }] }),
    )
    expect(html).toContain('Read in the book')
    expect(html).toContain('chapter 5, pages 59–61')
    expect(html).toContain('Look at one idea.')
  })

  it('shows nothing when a lesson has no pointers', () => {
    expect(renderToStaticMarkup(createElement(ReadInBookBox, { refs: [] }))).toBe('')
    expect(renderToStaticMarkup(createElement(ReadInBookBox, {}))).toBe('')
  })
})
