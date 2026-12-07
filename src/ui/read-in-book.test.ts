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
    expect(html).toContain('Beyond Feelings: A Guide to Critical Thinking')
    expect(html).toContain('edition 9')
    expect(html).toContain('chapter 5, pages 59–61')
    expect(html).toContain('Look at one idea.')
  })

  it('shows two pointers in order', () => {
    const html = renderToStaticMarkup(
      createElement(ReadInBookBox, {
        refs: [
          { book: 'beyond-feelings', edition: 9, chapter: 2, pages: '20–25', note: 'First note.' },
          { book: 'craft-of-research', edition: 4, chapter: 3, pages: '30–33', note: 'Second note.' },
        ],
      }),
    )
    expect(html).toContain('First note.')
    expect(html).toContain('Second note.')
    expect(html.indexOf('First note.')).toBeLessThan(html.indexOf('Second note.'))
    expect(html).toContain('The Craft of Research')
  })

  it('shows markup characters as plain text', () => {
    const html = renderToStaticMarkup(
      createElement(ReadInBookBox, { refs: [{ book: 'beyond-feelings', edition: 9, chapter: 5, pages: '1<b>2', note: 'Use <b>bold</b> & more.' }] }),
    )
    expect(html).not.toContain('<b>')
    expect(html).toContain('Use &lt;b&gt;bold&lt;/b&gt; &amp; more.')
    expect(html).toContain('1&lt;b&gt;2')
  })

  it('shows nothing when a lesson has no pointers', () => {
    expect(renderToStaticMarkup(createElement(ReadInBookBox, { refs: [] }))).toBe('')
    expect(renderToStaticMarkup(createElement(ReadInBookBox, {}))).toBe('')
  })
})
