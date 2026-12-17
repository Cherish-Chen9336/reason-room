// @vitest-environment jsdom
//
// Clicks through the REAL private page (src/private/main.tsx) in jsdom, a
// simulated browser, and proves that text typed into "My own problem" is never
// saved anywhere. It may go to exactly two places: the AI (when she presses
// "Get AI feedback") and the clipboard (when she presses "Copy my text").
//
// Every place the page could save or send is recorded, and the recorders are
// installed before the page loads. All texts here are invented marker strings.
// jsdom is not a real browser: see DECISIONS.md (2026-12-17) for what it can't show.

import { waitFor, within } from '@testing-library/dom'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db, DocSnap, Downloads, Sample, User } from './claude.ts'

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

// A variable path, so the node tsconfig doesn't follow main.tsx into CSS and JSON imports.
const PAGE = './main.tsx'

const MARK = 'zqxmark'
const CONTEXT = `${MARK}-context-5190: my reader is the lantern club treasurer, her question is about the spring outing, and the facts are invented.`
const OWN_ANSWER = `${MARK}-answer-8842: I recommend the outing, because the invented club survey shows support.`
const GIVEN_ANSWER = 'gvnmark-4417: I recommend a trial on Line B, because the Line A results may not carry over.'
const QUIZ_OPTION = 'u4-08-q1-a'
const AI_REPLY = '## Logic\n✓ Clear recommendation.\n## English\nNo corrections.'

interface World {
  /** claude.ai storage that survives a page reload, like the real one. */
  docs: Map<string, Record<string, unknown>>
  dbWrites: { path: string; data: unknown }[]
  downloads: { filename: string; data: string }[]
  samples: { input: string; duringPress: boolean }[]
  clipboard: { text: string; duringPress: boolean }[]
  local: { op: string; args: unknown[] }[]
  session: { op: string; args: unknown[] }[]
  cookies: string[]
  urlChanges: { how: string; args: unknown[] }[]
  network: { how: string; args: unknown[] }[]
  /** True only while the test is clicking "Get AI feedback". */
  pressing: boolean
  /** True only while the test is clicking "Copy my text". */
  copying: boolean
}

const newWorld = (): World => ({
  docs: new Map(),
  dbWrites: [],
  downloads: [],
  samples: [],
  clipboard: [],
  local: [],
  session: [],
  cookies: [],
  urlChanges: [],
  network: [],
  pressing: false,
  copying: false,
})

// --- recorders ---------------------------------------------------------------

type Restore = () => void
let restores: Restore[] = []

function patch<T extends object, K extends keyof T>(target: T, key: K, value: T[K]) {
  const had = Object.getOwnPropertyDescriptor(target, key)
  Object.defineProperty(target, key, { value, configurable: true, writable: true })
  restores.push(() => (had ? Object.defineProperty(target, key, had) : delete target[key]))
}

/** Installs every recorder. Must run before the page is loaded. */
function installRecorders(w: World) {
  // localStorage and sessionStorage: every write. (The contents at the end are checked too.)
  const proto = Storage.prototype
  for (const op of ['setItem', 'removeItem', 'clear'] as const) {
    const original = proto[op] as (...a: unknown[]) => unknown
    patch(proto, op, function (this: Storage, ...args: unknown[]) {
      const log = this === window.sessionStorage ? w.session : w.local
      log.push({ op, args })
      return original.apply(this, args)
    } as never)
  }
  // Cookies.
  const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')!
  Object.defineProperty(Document.prototype, 'cookie', {
    configurable: true,
    get: cookie.get,
    set(v: string) {
      w.cookies.push(v)
      cookie.set!.call(this, v)
    },
  })
  restores.push(() => Object.defineProperty(Document.prototype, 'cookie', cookie))
  // Page address and history.
  for (const how of ['pushState', 'replaceState', 'back', 'forward', 'go'] as const) {
    const original = History.prototype[how] as (...a: unknown[]) => unknown
    patch(History.prototype, how, function (this: History, ...args: unknown[]) {
      w.urlChanges.push({ how, args })
      return original.apply(this, args)
    } as never)
  }
  // Anything sent over the network.
  patch(globalThis, 'fetch', ((...args: unknown[]) => {
    w.network.push({ how: 'fetch', args })
    return Promise.reject(new Error('network is closed in this test'))
  }) as never)
  const xhr = XMLHttpRequest.prototype
  const open = xhr.open as (...a: unknown[]) => unknown
  patch(xhr, 'open', function (this: XMLHttpRequest, ...args: unknown[]) {
    w.network.push({ how: 'xhr.open', args })
    return open.apply(this, args)
  } as never)
  patch(xhr, 'send', function (this: XMLHttpRequest, ...args: unknown[]) {
    w.network.push({ how: 'xhr.send', args })
    return undefined // nothing leaves the test
  } as never)
  // jsdom has no sendBeacon, so the recorder is the only one.
  Object.defineProperty(navigator, 'sendBeacon', {
    configurable: true,
    value: (...args: unknown[]) => {
      w.network.push({ how: 'sendBeacon', args })
      return true
    },
  })
  restores.push(() => delete (navigator as unknown as Record<string, unknown>).sendBeacon)
  // jsdom does not implement scrolling; the page scrolls to a lesson when it opens one.
  patch(Element.prototype, 'scrollIntoView', (() => {}) as never)
}

/** A fake window.claude. Every call is recorded in the world. */
function installClaude(w: World, opts: { db: boolean }) {
  const db: Db = {
    doc: (path) => ({
      get: () => Promise.resolve(snap(w.docs.get(path))),
      set: (data) => {
        w.dbWrites.push({ path, data: structuredClone(data) })
        w.docs.set(path, structuredClone(data))
        return Promise.resolve()
      },
    }),
    collection: (path) => ({
      get: () =>
        Promise.resolve({
          docs: [...w.docs.entries()]
            .filter(([p]) => p.startsWith(`${path}/`))
            .map(([p, d]) => ({ id: p.slice(path.length + 1), ...snap(d) })),
        }),
    }),
  }
  const snap = (d: Record<string, unknown> | undefined): DocSnap => ({ exists: d !== undefined, data: () => d })
  const user: User = { id: () => Promise.resolve('user-1'), isOwner: () => Promise.resolve(true) }
  const sample: Sample = (input) => {
    w.samples.push({ input, duringPress: w.pressing })
    return Promise.resolve({ text: AI_REPLY })
  }
  const downloads: Downloads = {
    save: (req) => {
      w.downloads.push(structuredClone(req))
      return Promise.resolve({ status: 'saved' })
    },
  }
  const caps: Record<string, unknown> = { db: opts.db ? db : null, user, sample, downloads }
  window.claude = { use: ((name: string) => Promise.resolve(caps[name] ?? null)) as never }
}

// --- the page ----------------------------------------------------------------

/** Loads the real private page into a fresh #root, as the browser would. */
async function loadPage() {
  vi.resetModules()
  document.body.innerHTML = '<div id="root"></div>'
  await import(/* @vite-ignore */ PAGE)
  expect(held.roots, 'the page created a React root that closePage() can unmount').toHaveLength(1)
  await waitFor(() => expect(within(document.body).getByRole('heading', { name: 'Reason Room' })).toBeTruthy())
}

/**
 * A simulated person. userEvent.setup() puts its own clipboard stub on navigator,
 * so ours goes on after it. The Copy button is allowed to write here.
 */
function newPerson(w: World) {
  const user = userEvent.setup()
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: (text: string) => (w.clipboard.push({ text, duringPress: w.copying }), Promise.resolve()) },
  })
  restores.push(() => delete (navigator as unknown as Record<string, unknown>).clipboard)
  return user
}

/**
 * Closes the page the way a browser tab closes: it fires the closing events while
 * the recorders are still on, then unmounts the React page, then lets pending work
 * finish. Anything the page saves on the way out is recorded. Safe to call twice.
 */
async function closePage() {
  if (held.roots.length === 0) return
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
  try {
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new Event('beforeunload'))
  } finally {
    delete (document as unknown as Record<string, unknown>).visibilityState
    delete (document as unknown as Record<string, unknown>).hidden
  }
  const roots = held.roots.splice(0)
  roots.forEach((r) => r.unmount())
  await waitFor(() => expect(document.querySelector('#root')?.childElementCount ?? 0).toBe(0))
  // Let promises and timers the unmount may have started run (a yield, not a wait for time).
  for (let i = 0; i < 3; i++) await new Promise<void>((done) => setTimeout(done, 0))
}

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

  await user.click(lesson().getByRole('radio', { name: /Most of those hires joined one supportive/ }))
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

const everythingSavedOrSent = (w: World) => ({
  dbWrites: w.dbWrites,
  downloads: w.downloads,
  localWrites: w.local,
  sessionWrites: w.session,
  cookieWrites: w.cookies,
  urlChanges: w.urlChanges,
  network: w.network,
  // The state at the end, which also catches writes the recorders can't see.
  localNow: Object.fromEntries(Object.entries({ ...localStorage })),
  sessionNow: Object.fromEntries(Object.entries({ ...sessionStorage })),
  cookieNow: document.cookie,
  address: location.href,
  historyLength: history.length,
  storedDocs: Object.fromEntries(w.docs),
})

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
  await closePage() // before the recorders are removed
  restores.reverse().forEach((r) => r())
  restores = []
  delete window.claude
  document.body.innerHTML = ''
})

describe('the real private page, clicked through', { timeout: 30_000 }, () => {
  it('A: with claude.ai storage, her own-problem text is never saved or sent anywhere else', async () => {
    const user = newPerson(w)
    installClaude(w, { db: true })
    await loadPage()
    await openLesson(user)
    await useOwnProblem(user, w)
    await doRealSaves(user, w)

    // The recorders work: the real saves did reach claude.ai storage.
    await waitFor(() => expect(JSON.stringify(w.dbWrites)).toContain('gvnmark-4417'))
    expect(JSON.stringify(w.dbWrites)).toContain(QUIZ_OPTION)
    expect(w.dbWrites.every((d) => d.path.startsWith('data/users/user-1/visit-'))).toBe(true)

    await closePage()
    expectNoOwnText(w)
    expectOwnTextOnlyWhereAllowed(w)
  })

  it('B: without claude.ai storage (browser fallback), her own-problem text is never saved or sent anywhere else', async () => {
    const user = newPerson(w)
    installClaude(w, { db: false })
    await loadPage()
    expect(page().getByRole('alert').textContent).toContain('did not connect')
    await openLesson(user)
    await useOwnProblem(user, w)
    await doRealSaves(user, w)

    // The recorders work: the real saves did reach the browser fallback.
    await waitFor(() => expect(JSON.stringify(w.local)).toContain('gvnmark-4417'))
    expect(JSON.stringify(w.local)).toContain(QUIZ_OPTION)
    expect(localStorage.getItem('reason-room:progress')).toContain('gvnmark-4417')
    expect(w.dbWrites).toEqual([])

    await closePage()
    expectNoOwnText(w)
    expectOwnTextOnlyWhereAllowed(w)
  })

  it('C: after a reload, her own-problem boxes are empty and her given-case answer is still there', async () => {
    const user = newPerson(w)
    installClaude(w, { db: true })
    await loadPage()
    await openLesson(user)
    await useOwnProblem(user, w)
    await doRealSaves(user, w)
    await waitFor(() => expect(JSON.stringify(w.dbWrites)).toContain('gvnmark-4417'))

    // Close the first page (the recorders check what it does on the way out), then load it again
    // on the same stored data (same claude.ai storage, same browser storage).
    await closePage()
    expectNoOwnText(w)
    expectOwnTextOnlyWhereAllowed(w)
    installClaude(w, { db: true })
    await loadPage()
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

    await closePage()
    expectNoOwnText(w)
  })
})
