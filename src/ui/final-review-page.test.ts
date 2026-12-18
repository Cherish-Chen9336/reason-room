// @vitest-environment jsdom
//
// The final review on the real shared app in jsdom (a simulated browser, not a real one):
// its section headings, the "First try" line, and a second progress load that finishes late.
// The rules behind them are tested in toc.test.ts, first-try.test.ts and progress-state.test.ts.
import { join } from 'node:path'
import { waitFor, within } from '@testing-library/dom'
import { userEvent } from '@testing-library/user-event'
import { createElement, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import type { Answerable, ContentBundle, FlawItem } from '../content/types.ts'
import { emptyProgress, readProgress, recordAnswer, type Progress, type SavedAnswer } from '../progress/model.ts'
import { browserStore, type NewRecords, type ProgressStore } from '../progress/store.ts'
import { App, type Extras } from './App.tsx'

const bundle = loadContent(join(import.meta.dirname, '..', '..', 'content'))
const KEY = 'reason-room:progress'
let root: Root | undefined

const mixed = bundle.flaws.filter((f) => f.lesson === 'u6-01' && !f.retired)
const answerWith = (item: Answerable, ok: boolean, minute: number): SavedAnswer =>
  recordAnswer(item, item.options.find((o) => (o.correct === true) === ok)!.id, 'r0', new Date(Date.UTC(2026, 10, 1, 9, minute)))
const seed = (answers: SavedAnswer[]) => localStorage.setItem(KEY, JSON.stringify({ progress_format: 1, answers, writing: [] } satisfies Progress))
const stored = () => readProgress(JSON.parse(localStorage.getItem(KEY) ?? 'null')).progress

async function mount(store: ProgressStore = browserStore(), extras?: Extras, strict = false, content: ContentBundle = bundle) {
  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root')!)
  const app = createElement(App, { bundle: content, store, extras })
  root.render(strict ? createElement(StrictMode, null, app) : app)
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
const openLesson = async (user: ReturnType<typeof userEvent.setup>, title: string) => {
  await user.click(toc().getAllByRole('button', { name: title })[0])
}
const lessonEl = (id: string) => within(document.getElementById(id)!)
/** The fieldset of one mixed argument. */
const fieldsetOf = (f: FlawItem) => within([...document.getElementById('u6-01')!.querySelectorAll('fieldset')].find((x) => x.textContent!.includes(f.argument.split('\n')[0].slice(0, 30)))! as HTMLElement)
const choose = async (user: ReturnType<typeof userEvent.setup>, f: FlawItem, ok: boolean) => {
  const option = f.options.find((o) => (o.correct === true) === ok)!
  await user.click(fieldsetOf(f).getByRole('radio', { name: option.text }))
}

describe('the final review on the page', () => {
  it('shows Mixed arguments and two numbered writing tasks, and no Spot the flaw', async () => {
    const user = userEvent.setup()
    await mount()
    await openLesson(user, 'Final review')
    const review = lessonEl('u6-01')
    expect(review.getByRole('heading', { name: 'Mixed arguments' })).toBeTruthy()
    expect(review.getByRole('heading', { name: 'Writing task 1 of 2' })).toBeTruthy()
    expect(review.getByRole('heading', { name: 'Writing task 2 of 2' })).toBeTruthy()
    expect(review.queryByRole('heading', { name: 'Spot the flaw' })).toBeNull()
    expect(review.queryByRole('heading', { name: 'Writing task' })).toBeNull()
    expect(review.queryByRole('heading', { name: 'Quiz' })).toBeNull()
    expect(document.getElementById('u6-01')!.querySelectorAll('fieldset')).toHaveLength(12)
    // The contents list shows the same sections, in the same order.
    const labels = [...document.querySelectorAll('nav.toc li.open ul li button')].map((b) => b.textContent)
    expect(labels.slice(-2)).toEqual(['Mixed arguments', 'Writing tasks'])
  })

  it('keeps the usual headings in an ordinary lesson', async () => {
    const user = userEvent.setup()
    await mount()
    await openLesson(user, 'Persuade one person')
    const lesson = lessonEl('u5-04')
    expect(lesson.getByRole('heading', { name: 'Spot the flaw' })).toBeTruthy()
    expect(lesson.getByRole('heading', { name: 'Writing task' })).toBeTruthy()
    expect(lesson.queryByText(/^First try:/)).toBeNull()
  })

  it('shows "First try" only when all twelve have an answer, counts the first answers, and ignores retries', async () => {
    const user = userEvent.setup()
    // Eleven are answered already: eight right, three wrong. Nothing is shown yet.
    seed(mixed.slice(0, 11).map((f, i) => answerWith(f, i < 8, i)))
    await mount()
    await openLesson(user, 'Final review')
    expect(lessonEl('u6-01').queryByText(/First try:/)).toBeNull()

    await choose(user, mixed[11], true)
    await waitFor(() => expect(lessonEl('u6-01').getByText('First try: 9 of 12 right.')).toBeTruthy())
    await waitFor(() => expect(stored().answers).toHaveLength(12))

    // A wrong first answer is tried again and now right: the first try still stands.
    const retry = fieldsetOf(mixed[10]).getByRole('button', { name: 'Try again' })
    await user.click(retry)
    await choose(user, mixed[10], true)
    await waitFor(() => expect(stored().answers).toHaveLength(13))
    expect(lessonEl('u6-01').getByText('First try: 9 of 12 right.')).toBeTruthy()
  })

  it('does not count an answer to an earlier version as an answer', async () => {
    const user = userEvent.setup()
    // Item 1 has changed since it was answered: its saved answer is for version 1, the page has version 2.
    const changed = { ...bundle, flaws: bundle.flaws.map((f) => (f.id === mixed[0].id ? { ...f, version: 2 } : f)) }
    seed([answerWith(mixed[0], true, 0), ...mixed.slice(1).map((f, i) => answerWith(f, true, i + 1))])
    await mount(browserStore(), undefined, false, changed)
    await openLesson(user, 'Final review')
    expect(lessonEl('u6-01').queryByText(/First try:/)).toBeNull()
    expect(lessonEl('u6-01').getByText(/You answered an earlier version of this question/)).toBeTruthy()
    await choose(user, mixed[0], false)
    await waitFor(() => expect(lessonEl('u6-01').getByText('First try: 11 of 12 right.')).toBeTruthy())
  })
})

// A store whose reads we finish by hand, so a load can be made to end late.
function slowStore(initial: Progress) {
  const pending: Array<(r: { progress: Progress; rejected: number }) => void> = []
  const added: NewRecords[] = []
  let calls = 0
  const store: ProgressStore = {
    where: 'a test store',
    load: () => {
      calls++
      return new Promise((resolve) => pending.push(resolve))
    },
    add: (records) => {
      added.push(records)
      return Promise.resolve()
    },
  }
  return { store, added, loads: () => calls, finish: (i: number, progress: Progress = initial) => pending[i]({ progress, rejected: 0 }) }
}

describe('a second progress load that finishes late', () => {
  const exported: Progress[] = []
  const extras: Extras = { exportProgress: (p) => (exported.push(p), Promise.resolve()) }
  const exportNow = async (user: ReturnType<typeof userEvent.setup>) => {
    exported.length = 0
    await user.click(within(document.body).getByRole('button', { name: 'Export my progress' }))
    await waitFor(() => expect(exported).toHaveLength(1))
    return exported[0]
  }
  const items = (p: Progress) => p.answers.map((a) => a.item).sort()

  it('keeps an answer given in the meantime, and exports every record in storage', async () => {
    const user = userEvent.setup()
    const a1 = answerWith(mixed[0], true, 1)
    const a2 = answerWith(mixed[1], false, 2)
    const first = slowStore({ ...emptyProgress(), answers: [a1] })
    document.body.innerHTML = '<div id="root"></div>'
    root = createRoot(document.getElementById('root')!)
    root.render(createElement(App, { bundle, store: first.store, extras }))
    await waitFor(() => expect(first.loads()).toBe(1))
    first.finish(0)
    await waitFor(() => expect(within(document.body).getByRole('heading', { name: 'Reason Room' })).toBeTruthy())

    // The learner answers a question, then the page asks for progress again (here: a new store object).
    await openLesson(user, 'Final review')
    await choose(user, mixed[2], true)
    await waitFor(() => expect(first.added).toHaveLength(1))
    const second = slowStore({ ...emptyProgress(), answers: [a1, a2] })
    root.render(createElement(App, { bundle, store: second.store, extras }))
    await waitFor(() => expect(second.loads()).toBe(1))
    // The second load finishes late. It was read before the third answer was saved.
    second.finish(0)
    await waitFor(async () => expect(items(await exportNow(user))).toContain(mixed[1].id))
    const shown = await exportNow(user)
    expect(items(shown)).toEqual([mixed[0].id, mixed[1].id, mixed[2].id].sort()) // the new answer stays, and storage's own are all there
  })

  it('ignores a load of a store that was replaced before it finished', async () => {
    const user = userEvent.setup()
    const stale = answerWith(mixed[0], false, 1)
    const fresh = answerWith(mixed[1], true, 2)
    const oldStore = slowStore({ ...emptyProgress(), answers: [stale] })
    document.body.innerHTML = '<div id="root"></div>'
    root = createRoot(document.getElementById('root')!)
    root.render(createElement(App, { bundle, store: oldStore.store, extras }))
    await waitFor(() => expect(oldStore.loads()).toBe(1))
    const newStore = slowStore({ ...emptyProgress(), answers: [fresh] })
    root.render(createElement(App, { bundle, store: newStore.store, extras }))
    await waitFor(() => expect(newStore.loads()).toBe(1))
    newStore.finish(0)
    await waitFor(() => expect(within(document.body).getByRole('heading', { name: 'Reason Room' })).toBeTruthy())
    oldStore.finish(0) // late, and for a store that is no longer in use
    await new Promise((r) => setTimeout(r, 20))
    expect(items(await exportNow(user))).toEqual([mixed[1].id])
  })

  it('does not replace a page that is ready with an error from a late failed load', async () => {
    const first = slowStore(emptyProgress())
    document.body.innerHTML = '<div id="root"></div>'
    root = createRoot(document.getElementById('root')!)
    const failing: ProgressStore = { ...first.store, load: () => Promise.reject(new Error('disk gone')) }
    root.render(createElement(App, { bundle, store: first.store, extras }))
    await waitFor(() => expect(first.loads()).toBe(1))
    first.finish(0)
    await waitFor(() => expect(within(document.body).getByRole('heading', { name: 'Reason Room' })).toBeTruthy())
    root.render(createElement(App, { bundle, store: failing, extras }))
    await new Promise((r) => setTimeout(r, 20))
    expect(within(document.body).getByRole('heading', { name: 'Reason Room' })).toBeTruthy()
    expect(document.body.textContent).not.toContain("Couldn't load your progress")
  })

  it('still shows an error when the first load fails', async () => {
    document.body.innerHTML = '<div id="root"></div>'
    root = createRoot(document.getElementById('root')!)
    const failing: ProgressStore = { where: 'x', load: () => Promise.reject(new Error('disk gone')), add: () => Promise.resolve() }
    root.render(createElement(App, { bundle, store: failing }))
    await waitFor(() => expect(document.body.textContent).toContain("Couldn't load your progress: disk gone"))
  })

  it('still loads once in StrictMode, which runs every effect twice', async () => {
    seed([answerWith(mixed[0], true, 1)])
    await mount(browserStore(), extras, true)
    const user = userEvent.setup()
    expect(items(await exportNow(user))).toEqual([mixed[0].id])
  })
})
