// @vitest-environment jsdom
//
// Clicks through the REAL private page (src/private/main.tsx) in jsdom, a
// simulated browser, and proves that text typed into "My own problem" is never
// saved anywhere. It may go to exactly two places: the AI (when she presses
// "Get AI feedback") and the clipboard (when she presses "Copy my text").
//
// Every place the page could save or send is recorded (see page-test-kit.ts), and the recorders are
// installed before the page loads. All texts here are invented marker strings.
// jsdom is not a real browser: see DECISIONS.md (2026-12-17) for what it can't show.

import { waitFor, within } from '@testing-library/dom'
import type { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closePage, everythingSavedOrSent, installClaude, installRecorders, loadPage, newPerson, newWorld, removeRecorders, type World } from './page-test-kit.ts'

// The page creates its own React root inside main.tsx. This wrapper calls the real
// createRoot and keeps each root, so closePage() can unmount it, as a closing tab would.
const held = vi.hoisted(() => ({ roots: [] as { unmount(): void }[] }))
vi.mock('react-dom/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-dom/client')>()
  return {
    ...real,
    createRoot: (...args: Parameters<typeof real.createRoot>) => {
      const root = real.createRoot(...args)
      held.roots.push(root)
      return root
    },
  }
})

const MARK = 'zqxmark'
const CONTEXT = `${MARK}-context-5190: my reader is the lantern club treasurer, her question is about the spring outing, and the facts are invented.`
const OWN_ANSWER = `${MARK}-answer-8842: I recommend the outing, because the invented club survey shows support.`
const GIVEN_ANSWER = 'gvnmark-4417: I recommend a trial on Line B, because the Line A results may not carry over.'
const QUIZ_OPTION = 'u4-08-q1-a'

const page = () => within(document.body)
const lesson = () => within(document.getElementById('u4-08')!)
const button = (scope: ReturnType<typeof within>, name: string | RegExp) => scope.getByRole('button', { name })

async function openLesson(user: ReturnType<typeof userEvent.setup>) {
  const nav = within(document.querySelector('nav.toc') as HTMLElement)
  // The lesson may already be open (the page remembers the last screen), but clicking is harmless.
  await user.click(nav.getByRole('button', { name: 'Write one argument' }))
  await waitFor(() => expect(document.getElementById('u4-08')!.hidden).toBe(false))
}

/** The own-problem steps. Her texts may go only to the AI and the clipboard. */
async function useOwnProblem(user: ReturnType<typeof userEvent.setup>, w: World) {
  await user.click(button(lesson(), 'My own problem'))
  const context = await lesson().findByRole('textbox', { name: 'Your reader, their question, and your facts' })
  await user.type(context, CONTEXT)
  await user.type(lesson().getByRole('textbox', { name: 'Your answer' }), OWN_ANSWER)
  await user.click(lesson().getAllByRole('checkbox')[0]!)
  const hint = lesson().queryByRole('button', { name: /Show a hint/ })
  if (hint) await user.click(hint)

  w.pressing = true
  await user.click(button(lesson(), 'Get AI feedback'))
  w.pressing = false
  await lesson().findByRole('heading', { name: 'Logic' })

  // Nothing may have been copied yet: not while typing, not during the AI feedback.
  expect(w.clipboard).toEqual([])
  w.copying = true
  await user.click(button(lesson(), 'Copy my text'))
  w.copying = false
  await lesson().findByText('Copied.')
}

/** Things that really save: a quiz answer, a given-case answer, moving around, export. */
async function doRealSaves(user: ReturnType<typeof userEvent.setup>, w: World) {
  await user.click(button(lesson(), 'The given case'))
  await user.type(await lesson().findByRole('textbox', { name: 'Your answer' }), GIVEN_ANSWER)
  await user.click(button(lesson(), 'Save my answer'))
  await lesson().findByRole('button', { name: /Saved/ })

  await user.click(lesson().getByRole('radio', { name: /Most buddy hires joined one supportive team/ }))
  await lesson().findByText(/Correct\./)

  // Another lesson and back.
  const links = [...document.querySelectorAll<HTMLElement>('nav.toc > ol > li > button.toc-link')]
  await user.click(links.find((b) => b.textContent !== 'Write one argument')!)
  await waitFor(() => expect(document.getElementById('u4-08')!.hidden).toBe(true))
  await openLesson(user)

  await user.click(button(page(), 'Export my progress'))
  await waitFor(() => expect(w.downloads).toHaveLength(1))
}

// --- the checks --------------------------------------------------------------

function expectNoOwnText(w: World) {
  // Both markers share one word, so a piece of either is caught. The failure names the places that hold it.
  const holding = Object.entries(everythingSavedOrSent(w))
    .filter(([, place]) => JSON.stringify(place).toLowerCase().includes(MARK) || JSON.stringify(place).includes(encodeURIComponent(CONTEXT)))
    .map(([name]) => name)
  expect(holding, 'places that hold her own-problem text').toEqual([])
  expect(location.href).toBe('http://localhost:3000/')
  expect(w.urlChanges).toEqual([])
  expect(w.network).toEqual([])
  expect(w.cookies).toEqual([])
  expect(w.session).toEqual([])
}

function expectOwnTextOnlyWhereAllowed(w: World) {
  // The AI got both texts, once, and only because she pressed "Get AI feedback".
  const asks = w.samples.filter((s) => s.input.includes(CONTEXT) && s.input.includes(OWN_ANSWER))
  expect(asks).toHaveLength(1)
  expect(asks[0]!.duringPress).toBe(true)
  expect(w.samples.filter((s) => s.input.includes(MARK))).toHaveLength(1)
  expect(w.samples).toHaveLength(1)
  // The clipboard got both texts, once, and only during her press of "Copy my text".
  expect(w.clipboard).toHaveLength(1)
  expect(w.clipboard[0]!.duringPress).toBe(true)
  expect(w.clipboard[0]!.text).toContain(CONTEXT)
  expect(w.clipboard[0]!.text).toContain(OWN_ANSWER)
}

// --- the tests ---------------------------------------------------------------

let w: World
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  w = newWorld()
  installRecorders(w)
})
afterEach(async () => {
  await closePage(held) // before the recorders are removed
  removeRecorders()
  delete window.claude
  document.body.innerHTML = ''
})

describe('the real private page, clicked through', { timeout: 30_000 }, () => {
  it('A: with claude.ai storage, her own-problem text is never saved or sent anywhere else', async () => {
    const user = newPerson(w)
    installClaude(w, { db: true })
    await loadPage(held)
    await openLesson(user)
    await useOwnProblem(user, w)
    await doRealSaves(user, w)

    // The recorders work: the real saves did reach claude.ai storage.
    await waitFor(() => expect(JSON.stringify(w.dbWrites)).toContain('gvnmark-4417'))
    expect(JSON.stringify(w.dbWrites)).toContain(QUIZ_OPTION)
    expect(w.dbWrites.every((d) => d.path.startsWith('data/users/user-1/visit-'))).toBe(true)

    await closePage(held)
    expectNoOwnText(w)
    expectOwnTextOnlyWhereAllowed(w)
  })

  it('B: without claude.ai storage (browser fallback), her own-problem text is never saved or sent anywhere else', async () => {
    const user = newPerson(w)
    installClaude(w, { db: false })
    await loadPage(held)
    expect(page().getByRole('alert').textContent).toContain('did not connect')
    await openLesson(user)
    await useOwnProblem(user, w)
    await doRealSaves(user, w)

    // The recorders work: the real saves did reach the browser fallback.
    await waitFor(() => expect(JSON.stringify(w.local)).toContain('gvnmark-4417'))
    expect(JSON.stringify(w.local)).toContain(QUIZ_OPTION)
    expect(localStorage.getItem('reason-room:progress')).toContain('gvnmark-4417')
    expect(w.dbWrites).toEqual([])

    await closePage(held)
    expectNoOwnText(w)
    expectOwnTextOnlyWhereAllowed(w)
  })

  it('C: after a reload, her own-problem boxes are empty and her given-case answer is still there', async () => {
    const user = newPerson(w)
    installClaude(w, { db: true })
    await loadPage(held)
    await openLesson(user)
    await useOwnProblem(user, w)
    await doRealSaves(user, w)
    await waitFor(() => expect(JSON.stringify(w.dbWrites)).toContain('gvnmark-4417'))

    // Close the first page (the recorders check what it does on the way out), then load it again
    // on the same stored data (same claude.ai storage, same browser storage).
    await closePage(held)
    expectNoOwnText(w)
    expectOwnTextOnlyWhereAllowed(w)
    installClaude(w, { db: true })
    await loadPage(held)
    await openLesson(user)
    expect(document.body.textContent).not.toContain(MARK)

    // The given case: the saved answer is back.
    const given = await lesson().findByRole('textbox', { name: 'Your answer' })
    await waitFor(() => expect((given as HTMLTextAreaElement).value).toBe(GIVEN_ANSWER))
    expect(document.body.textContent).not.toContain(MARK)

    // The own problem: both boxes are empty.
    await user.click(button(lesson(), 'My own problem'))
    const context = await lesson().findByRole('textbox', { name: 'Your reader, their question, and your facts' })
    expect((context as HTMLTextAreaElement).value).toBe('')
    expect((lesson().getByRole('textbox', { name: 'Your answer' }) as HTMLTextAreaElement).value).toBe('')
    expect(document.body.textContent).not.toContain(MARK)

    await closePage(held)
    expectNoOwnText(w)
  })
})

// --- the final review: u6-01-w2 has "my own problem" too ----------------------------------------
//
// The same rule holds there: what she types is never saved, exported or remembered. The review has
// two writing tasks, so every step is scoped to "Writing task 2 of 2", the one with the own-problem switch.

const REVIEW_OPTION = 'f-u6-001-a'
const GIVEN_REVIEW_ANSWER = 'gvnmark-6620: 1. Do dogs off the lead cause more complaints than their numbers suggest?'

const reviewLesson = () => within(document.getElementById('u6-01')!)
const task2 = () => within(reviewLesson().getByRole('heading', { name: 'Writing task 2 of 2' }).closest('section') as HTMLElement)

async function openReview(user: ReturnType<typeof userEvent.setup>) {
  const nav = within(document.querySelector('nav.toc') as HTMLElement)
  await user.click(nav.getByRole('button', { name: 'Final review' }))
  await waitFor(() => expect(document.getElementById('u6-01')!.hidden).toBe(false))
}

async function useOwnProblemInReview(user: ReturnType<typeof userEvent.setup>, w: World) {
  await user.click(button(task2(), 'My own problem'))
  const context = await task2().findByRole('textbox', { name: 'Your issue, what you noted, and your sources' })
  await user.type(context, CONTEXT)
  await user.type(task2().getByRole('textbox', { name: 'Your answer' }), OWN_ANSWER)
  await user.click(task2().getAllByRole('checkbox')[0]!)
  const hint = task2().queryByRole('button', { name: /Show a hint/ })
  if (hint) await user.click(hint)

  w.pressing = true
  await user.click(button(task2(), 'Get AI feedback'))
  w.pressing = false
  await task2().findByRole('heading', { name: 'Logic' })

  expect(w.clipboard).toEqual([])
  w.copying = true
  await user.click(button(task2(), 'Copy my text'))
  w.copying = false
  await task2().findByText('Copied.')
}

async function doRealSavesInReview(user: ReturnType<typeof userEvent.setup>, w: World) {
  await user.click(button(task2(), 'The given case'))
  await user.type(await task2().findByRole('textbox', { name: 'Your answer' }), GIVEN_REVIEW_ANSWER)
  await user.click(button(task2(), 'Save my answer'))
  await task2().findByRole('button', { name: /Saved/ })

  await user.click(reviewLesson().getByRole('radio', { name: /^It makes a rule for 40 hotels/ }))
  await reviewLesson().findByText(/Correct\./)

  const links = [...document.querySelectorAll<HTMLElement>('nav.toc > ol > li > button.toc-link')]
  await user.click(links.find((b) => b.textContent !== 'Final review')!)
  await waitFor(() => expect(document.getElementById('u6-01')!.hidden).toBe(true))
  await openReview(user)

  await user.click(button(page(), 'Export my progress'))
  await waitFor(() => expect(w.downloads).toHaveLength(1))
}

describe('the real private page: the final review, clicked through', { timeout: 30_000 }, () => {
  it('D: her own-problem text in u6-01-w2 is never saved or sent anywhere else, and the real saves still work', async () => {
    const user = newPerson(w)
    installClaude(w, { db: true })
    await loadPage(held)
    await openReview(user)
    await useOwnProblemInReview(user, w)
    await doRealSavesInReview(user, w)

    await waitFor(() => expect(JSON.stringify(w.dbWrites)).toContain('gvnmark-6620'))
    expect(JSON.stringify(w.dbWrites)).toContain(REVIEW_OPTION)
    expect(w.dbWrites.every((d) => d.path.startsWith('data/users/user-1/visit-'))).toBe(true)
    // The export holds the given-case answer and the choice, and none of her own text.
    expect(JSON.stringify(w.downloads)).toContain('gvnmark-6620')
    expect(JSON.stringify(w.downloads)).not.toContain(MARK)

    await closePage(held)
    expectNoOwnText(w)
    expectOwnTextOnlyWhereAllowed(w)
  })

  it('E: after a reload, the own-problem boxes of u6-01-w2 are empty and the given-case answer is still there', async () => {
    const user = newPerson(w)
    installClaude(w, { db: true })
    await loadPage(held)
    await openReview(user)
    await useOwnProblemInReview(user, w)
    await doRealSavesInReview(user, w)
    await waitFor(() => expect(JSON.stringify(w.dbWrites)).toContain('gvnmark-6620'))

    await closePage(held)
    expectNoOwnText(w)
    installClaude(w, { db: true })
    await loadPage(held)
    await openReview(user)
    expect(document.body.textContent).not.toContain(MARK)

    const given = await task2().findByRole('textbox', { name: 'Your answer' })
    await waitFor(() => expect((given as HTMLTextAreaElement).value).toBe(GIVEN_REVIEW_ANSWER))

    await user.click(button(task2(), 'My own problem'))
    const context = await task2().findByRole('textbox', { name: 'Your issue, what you noted, and your sources' })
    expect((context as HTMLTextAreaElement).value).toBe('')
    expect((task2().getByRole('textbox', { name: 'Your answer' }) as HTMLTextAreaElement).value).toBe('')
    expect(document.body.textContent).not.toContain(MARK)

    await closePage(held)
    expectNoOwnText(w)
  })
})
