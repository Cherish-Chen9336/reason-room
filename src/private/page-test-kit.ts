// Shared parts of the page tests (not a test itself). It loads the REAL private page
// (src/private/main.tsx) in jsdom, a simulated browser, with a recorder on every place
// the page could save or send. The recorders are installed before the page loads.
// jsdom is not a real browser: see DECISIONS.md (2026-12-17) for what it can't show.

import { waitFor, within } from '@testing-library/dom'
import { userEvent } from '@testing-library/user-event'
import { expect, vi } from 'vitest'
import type { Db, DocSnap, Downloads, Sample, User } from './claude.ts'

/** The React roots the page created. The test file fills it from its vi.mock of react-dom/client. */
export interface Held {
  roots: { unmount(): void }[]
}

// A variable path, so the node tsconfig doesn't follow main.tsx into CSS and JSON imports.
const PAGE = './main.tsx'

export const AI_REPLY = '## Logic\n✓ Clear recommendation.\n## English\nNo corrections.'

export interface World {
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
  /** True only while the test is clicking a button that may ask the AI ("Get AI feedback", Send, Finish, Try again). */
  pressing: boolean
  /** True only while the test is clicking a Copy button. */
  copying: boolean
}

export const newWorld = (): World => ({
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
export function installRecorders(w: World) {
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

/** Removes every recorder. Call it after closePage(), never before. */
export function removeRecorders() {
  restores.reverse().forEach((r) => r())
  restores = []
}

/** A fake window.claude. Every call is recorded in the world. */
export function installClaude(
  w: World,
  opts: {
    db: boolean
    /** Gives the reply for one sample call. Default: a fixed feedback reply. */
    reply?: (input: string) => { text: string; truncated?: boolean } | Promise<{ text: string; truncated?: boolean }>
    /** No `sample` capability at all (the AI is not available). */
    noSample?: boolean
  },
) {
  const snap = (d: Record<string, unknown> | undefined): DocSnap => ({ exists: d !== undefined, data: () => d })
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
  const user: User = { id: () => Promise.resolve('user-1'), isOwner: () => Promise.resolve(true) }
  const sample: Sample = (input) => {
    w.samples.push({ input, duringPress: w.pressing })
    return Promise.resolve(opts.reply ? opts.reply(input) : { text: AI_REPLY })
  }
  const downloads: Downloads = {
    save: (req) => {
      w.downloads.push(structuredClone(req))
      return Promise.resolve({ status: 'saved' })
    },
  }
  const caps: Record<string, unknown> = { db: opts.db ? db : null, user, sample: opts.noSample ? null : sample, downloads }
  window.claude = { use: ((name: string) => Promise.resolve(caps[name] ?? null)) as never }
}

// --- the page ----------------------------------------------------------------

/** Loads the real private page into a fresh #root, as the browser would. */
export async function loadPage(held: Held) {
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
export function newPerson(w: World) {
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
export async function closePage(held: Held) {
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

/** Every place the page could have saved or sent something, and the state at the end. */
export const everythingSavedOrSent = (w: World) => ({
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
  title: document.title,
  historyLength: history.length,
  storedDocs: Object.fromEntries(w.docs),
})
