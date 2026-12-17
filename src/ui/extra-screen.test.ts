// @vitest-environment jsdom
//
// The shared App only knows a small, general thing: an optional extra screen. These tests
// show that the public app has no such entry and holds no partner code, and that the
// extra screen behaves like a lesson page (contents, Previous/Next, place, hidden, focus).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { waitFor, within } from '@testing-library/dom'
import { userEvent } from '@testing-library/user-event'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import { browserStore } from '../progress/store.ts'
import { App, type Extras } from './App.tsx'

const bundle = loadContent(join(import.meta.dirname, '..', '..', 'content'))
const here = import.meta.dirname
let root: Root | undefined

async function mount(extras?: Extras) {
  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root')!)
  root.render(createElement(App, { bundle, store: browserStore(), extras }))
  await waitFor(() => expect(within(document.body).getByRole('heading', { name: 'Reason Room' })).toBeTruthy())
}

beforeEach(() => {
  localStorage.clear()
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => {
  root?.unmount()
  root = undefined
  document.body.innerHTML = ''
})

const toc = () => within(document.querySelector('nav.toc') as HTMLElement)
const extra = (over: Partial<NonNullable<Extras['extraScreen']>> = {}) => ({ id: 'extra-x', label: 'Extra X', render: () => createElement('p', null, 'extra body'), ...over })

describe('the public app', () => {
  it('shows no partner entry and no extra screen', async () => {
    await mount()
    expect(toc().queryByRole('button', { name: /partner/i })).toBeNull()
    expect(document.body.textContent).not.toMatch(/practice partner|Claude plays/i)
    expect(document.getElementById('practice-partner')).toBeNull()
    const entries = [...document.querySelectorAll('nav.toc > ol > li > button.toc-link')].map((b) => b.textContent)
    // One entry per lesson, then the daily review (both apps have it). Nothing else.
    expect(entries).toHaveLength(bundle.units.flatMap((u) => u.lessons).filter((id) => !bundle.lessons.find((l) => l.id === id)!.retired).length + 1)
    expect(entries.at(-1)).toBe('Daily review')
  })

  it('has no partner code: nothing in the shared or public sources mentions it or imports from private', () => {
    const files = [...readdirSync(here).filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts')).map((f) => join(here, f)), join(here, '..', 'public', 'main.tsx')]
    expect(files.length).toBeGreaterThan(4)
    for (const f of files) {
      const code = readFileSync(f, 'utf8')
      expect(code, f).not.toMatch(/partner/i)
      expect(code, f).not.toMatch(/from '(\.\.\/)+private\//)
    }
    expect(readFileSync(join(here, '..', 'public', 'main.tsx'), 'utf8')).not.toMatch(/extraScreen/)
  })
})

describe('an extra screen', () => {
  it('joins the contents list, stays mounted but hidden, and gets focus when opened', async () => {
    await mount({ extraScreen: extra() })
    const entries = [...document.querySelectorAll('nav.toc > ol > li > button.toc-link')].map((b) => b.textContent)
    expect(entries.at(-1)).toBe('Extra X')
    const article = document.getElementById('extra-x')!
    expect(article.hidden).toBe(true)
    expect(article.textContent).toContain('extra body') // mounted while hidden
    await userEvent.setup().click(toc().getByRole('button', { name: 'Extra X' }))
    await waitFor(() => expect(article.hidden).toBe(false))
    expect(document.activeElement).toBe(article)
    expect(localStorage.getItem('reason-room:place')).toBe('extra-x')
  })

  it('is in Previous and Next, after the last lesson', async () => {
    await mount({ extraScreen: extra() })
    const user = userEvent.setup()
    const lessons = [...document.querySelectorAll('nav.toc > ol > li > button.toc-link')].slice(0, -1)
    await user.click(lessons.at(-1) as HTMLElement)
    const nav = within(document.querySelector('nav.prev-next') as HTMLElement)
    await user.click(nav.getByRole('button', { name: /Extra X/ }))
    expect(document.getElementById('extra-x')!.hidden).toBe(false)
    const after = within(document.querySelector('nav.prev-next') as HTMLElement)
    expect(after.queryByRole('button', { name: /→/ })).toBeNull() // it is the last screen
    expect(after.getByRole('button', { name: /←/ })).toBeTruthy()
  })

  it('keeps its state when you move to a lesson and back', async () => {
    let n = 0
    const Counter = () => createElement('span', { id: 'mounted-once' }, String(++n))
    await mount({ extraScreen: extra({ render: () => createElement(Counter) }) })
    const user = userEvent.setup()
    const first = document.getElementById('mounted-once')!
    await user.click(toc().getByRole('button', { name: 'Extra X' }))
    await user.click(document.querySelector('nav.toc > ol > li > button.toc-link') as HTMLElement)
    await user.click(toc().getByRole('button', { name: 'Extra X' }))
    expect(document.getElementById('mounted-once')).toBe(first)
  })

  it('is left out when its id is a lesson id or a section id', async () => {
    const lessonId = bundle.lessons[0]!.id
    await mount({ extraScreen: extra({ id: lessonId }) })
    expect(toc().queryByRole('button', { name: 'Extra X' })).toBeNull()
    expect(document.body.textContent).not.toContain('extra body')
    root!.unmount()
    await mount({ extraScreen: extra({ id: `${lessonId}-quiz` }) })
    expect(toc().queryByRole('button', { name: 'Extra X' })).toBeNull()
  })

  it('falls back to the first lesson when the remembered place is an extra screen that is not there', async () => {
    localStorage.setItem('reason-room:place', 'extra-x')
    await mount()
    const articles = [...document.querySelectorAll<HTMLElement>('main > article')]
    expect(articles[0]!.hidden).toBe(false)
    expect(articles.slice(1).every((a) => a.hidden)).toBe(true)
  })

  it('is shown when it is the remembered place', async () => {
    localStorage.setItem('reason-room:place', 'extra-x')
    await mount({ extraScreen: extra() })
    expect(document.getElementById('extra-x')!.hidden).toBe(false)
    expect(document.querySelector('[aria-current="page"]')!.textContent).toBe('Extra X')
  })
})
