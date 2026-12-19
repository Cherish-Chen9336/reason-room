// @vitest-environment jsdom
//
// Clicks through the REAL private page (src/private/main.tsx) in jsdom, a simulated
// browser, and proves that the practice partner's talk is never saved anywhere. Her
// notes, her turns and the partner's replies may go to exactly two places: the AI (only
// while she presses Send, Try again, or Finish) and the clipboard (only while she
// presses "Copy the talk").
//
// Every place the page could save or send is recorded (see page-test-kit.ts), and the
// recorders are installed before the page loads. All texts here are invented marker strings.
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

type Person = ReturnType<typeof userEvent.setup>

const MARK = 'pmarkzq'
const NOTES = `${MARK}-notes-3321: the listener is the owner of an invented kite shop, I ask for a day off, and my facts are invented. The fact against it: the shop is busy that day.`
const SAY = [
  `${MARK}-opening-1001: I know you want the shop to run well, and I ask for Friday off.`,
  `${MARK}-reply-1-2002: It would be one day, and my friend can cover.`,
  `${MARK}-reply-2-3003: I do not know the exact sales for that day. I will check by Monday.`,
  `${MARK}-reply-3-4004: I ask for this one Friday only.`,
]
const PARTNER = [`${MARK}-partner-q1-5001: Why Friday?`, `${MARK}-partner-q2-5002: Who covers the shop?`, `${MARK}-partner-q3-5003: What are the sales that day?`]
const DECISION = `${MARK}-partner-decision-5004: A smaller yes. One Friday is fine, if you send the sales figure first.`
const FEEDBACK = `## Logic\n✓ ${MARK}-feedback-6001: clear opening.\n## English\nNo corrections.`
const GIVEN_ANSWER = 'gvnmark-9917: I recommend a trial on Line B, because the Line A results may not carry over.'
const QUIZ_OPTION = 'u4-08-q1-a'

/** The AI of this test: three questions, then a decision, then feedback. The second question fails once. */
function makeAi() {
  let questions = 0
  let failedOnce = false
  return (input: string) => {
    if (input.includes('CHECKLIST:')) return { text: FEEDBACK }
    if (input.includes('This turn is the decision.')) return { text: DECISION }
    if (questions === 1 && !failedOnce) {
      failedOnce = true
      return Promise.reject({ code: 'rate_limited' }) as never
    }
    return { text: PARTNER[questions++]! }
  }
}

const page = () => within(document.body)
const partner = () => within(document.getElementById('practice-partner')!)
const button = (scope: ReturnType<typeof within>, name: string | RegExp) => scope.getByRole('button', { name })
const toc = () => within(document.querySelector('nav.toc') as HTMLElement)

async function openPartner(user: Person) {
  await user.click(toc().getByRole('button', { name: 'Practice partner' }))
  await waitFor(() => expect(document.getElementById('practice-partner')!.hidden).toBe(false))
}

/** Presses a button that is allowed to ask the AI, and marks the press for the recorder. */
async function pressAsking(user: Person, w: World, b: HTMLElement) {
  w.pressing = true
  try {
    await user.click(b)
  } finally {
    w.pressing = false
  }
}

/** A whole talk, with a failure and a Try again, ending in feedback, then Copy. */
async function playTalk(user: Person, w: World) {
  // Setup: her own notes. Nothing may go to the AI yet.
  await user.click(partner().getByRole('radio', { name: 'My own situation' }))
  await user.click(partner().getByRole('radio', { name: 'The listener is an interviewer' }))
  await user.type(partner().getByRole('textbox', { name: 'Write the listener, your request and your facts' }), NOTES)
  expect(partner().getByText('A good talk:')).toBeTruthy()
  await user.click(button(partner(), 'Start the talk'))
  expect(w.samples).toHaveLength(0)

  const box = () => partner().getByRole('textbox', { name: 'Your message' }) as HTMLTextAreaElement
  await user.type(box(), SAY[0]!)
  expect(w.samples).toHaveLength(0) // typing sends nothing
  await pressAsking(user, w, button(partner(), 'Send'))
  await partner().findByText(PARTNER[0]!, { selector: 'li span' })
  expect(document.activeElement).toBe(box()) // focus is in the box, ready for the next turn
  expect(within(document.querySelector('[role="status"].sr-only') as HTMLElement).getByText(`Partner: ${PARTNER[0]}`)).toBeTruthy() // announced

  // Reply 1: the AI fails once. Her text stays, and nothing is added.
  await user.type(box(), SAY[1]!)
  await pressAsking(user, w, button(partner(), 'Send'))
  await partner().findByText(/The partner could not answer: Too many requests/)
  expect(box().value).toBe(SAY[1])
  expect(partner().queryByText(SAY[1]!, { selector: 'li span' })).toBeNull()
  const calls = w.samples.length
  await new Promise<void>((done) => setTimeout(done, 50))
  expect(w.samples).toHaveLength(calls) // never retried by itself
  const retry = button(partner(), 'Try again')
  expect(document.activeElement).toBe(retry)
  await pressAsking(user, w, retry)
  await partner().findByText(PARTNER[1]!, { selector: 'li span' })
  expect(partner().getAllByText(SAY[1]!, { selector: 'li span' })).toHaveLength(1) // no duplicate turn

  // Reply 2, then the third question has been asked.
  await user.type(box(), SAY[2]!)
  await pressAsking(user, w, button(partner(), 'Send'))
  await partner().findByText(PARTNER[2]!, { selector: 'li span' })

  // Reply 3 gets the decision. The box goes away and focus moves to Finish.
  await user.type(box(), SAY[3]!)
  await pressAsking(user, w, button(partner(), 'Send'))
  await partner().findByText(DECISION, { selector: 'li span' })
  expect(partner().queryByRole('textbox', { name: 'Your message' })).toBeNull()
  expect(document.activeElement).toBe(button(partner(), 'Finish and get feedback'))
  // The talk is a list, with a label for each speaker.
  const items = within(partner().getByRole('list', { name: 'The talk' })).getAllByRole('listitem')
  expect(items).toHaveLength(8)
  expect(items.map((li) => li.querySelector('strong')!.textContent)).toEqual(['You:', 'Partner:', 'You:', 'Partner:', 'You:', 'Partner:', 'You:', 'Partner:'])

  // Finish: the feedback arrives and gets focus.
  await pressAsking(user, w, button(partner(), 'Finish and get feedback'))
  await partner().findByText(/clear opening/)
  await waitFor(() => expect(document.activeElement).toBe(partner().getByRole('heading', { name: 'Feedback' }).parentElement))
  expect(partner().getByRole('heading', { name: 'Logic' })).toBeTruthy()
  expect(partner().getByRole('heading', { name: 'English' })).toBeTruthy()

  // Nothing was copied yet. Then Copy.
  expect(w.clipboard).toEqual([])
  w.copying = true
  await user.click(button(partner(), 'Copy the talk'))
  w.copying = false
  await partner().findByText('Copied.')
}

/** Things that really save: a given-case answer, a quiz answer, moving around, export. */
async function doRealSaves(user: Person, w: World) {
  await user.click(toc().getByRole('button', { name: 'Write one argument' }))
  await waitFor(() => expect(document.getElementById('u4-08')!.hidden).toBe(false))
  const lesson = within(document.getElementById('u4-08')!)
  await user.type(await lesson.findByRole('textbox', { name: 'Your answer' }), GIVEN_ANSWER)
  await user.click(button(lesson, 'Save my answer'))
  await lesson.findByRole('button', { name: /Saved/ })
  await user.click(lesson.getByRole('radio', { name: /Most buddy hires joined one supportive team/ }))
  await lesson.findByText(/Correct\./)
  // Another lesson, then back to the partner screen.
  const links = [...document.querySelectorAll<HTMLElement>('nav.toc > ol > li > button.toc-link')]
  await user.click(links.find((b) => b.textContent !== 'Write one argument' && b.textContent !== 'Practice partner')!)
  await openPartner(user)
  await user.click(button(page(), 'Export my progress'))
  await waitFor(() => expect(w.downloads).toHaveLength(1))
}

// --- the checks --------------------------------------------------------------

/** The names of the places that hold any marker (a piece of any marker counts), also URL-encoded. */
function placesHolding(w: World): string[] {
  return Object.entries(everythingSavedOrSent(w))
    .filter(([, place]) => {
      const text = JSON.stringify(place)
      return text.toLowerCase().includes(MARK) || text.includes(encodeURIComponent(MARK)) || text.includes(encodeURIComponent(SAY[0]!))
    })
    .map(([name]) => name)
}

function expectNoPartnerText(w: World) {
  expect(placesHolding(w), 'places that hold her talk').toEqual([])
  expect(document.title).not.toContain(MARK)
  expect(location.href).toBe('http://localhost:3000/')
  expect(w.urlChanges).toEqual([])
  expect(w.network).toEqual([])
  expect(w.cookies).toEqual([])
  expect(w.session).toEqual([])
  // The only thing remembered about the talk is the name of the screen.
  const placeWrites = w.local.filter((x) => JSON.stringify(x.args).includes('practice-partner'))
  for (const wr of placeWrites) expect(wr.args).toEqual(['reason-room:place', 'practice-partner'])
}

/** The AI got her words only because of a press. The clipboard got them only because of Copy. */
function expectTextOnlyWhereAllowed(w: World) {
  // 1 opening + 1 failed reply 1 + 1 Try again + reply 2 + reply 3 (the decision) + 1 Finish.
  expect(w.samples).toHaveLength(6)
  expect(w.samples.every((s) => s.duringPress)).toBe(true)
  // Her notes went along with every partner call, and with Finish. The checklist call is the last.
  expect(w.samples.every((s) => s.input.includes(MARK))).toBe(true)
  expect(w.samples.filter((s) => s.input.includes(NOTES.replace(/\n/g, '\\n')) || s.input.includes(JSON.stringify(NOTES).slice(1, -1)))).toHaveLength(6)
  expect(w.samples[5]!.input).toContain('CHECKLIST:')
  expect(w.samples[5]!.input).toContain(JSON.stringify(SAY[3]!).slice(1, -1))
  // Her words and the partner's replies are inside JSON data lines, never loose in the prompt.
  for (const s of w.samples) for (const line of s.input.split('\n')) if (line.includes(MARK)) expect(line).toMatch(/^(SITUATION_JSON|TALK_JSON)/)
  expect(w.clipboard).toHaveLength(1)
  expect(w.clipboard[0]!.duringPress).toBe(true)
  const copied = w.clipboard[0]!.text
  for (const part of [NOTES, ...SAY, ...PARTNER, DECISION, '✓ pmarkzq-feedback-6001']) expect(copied).toContain(part)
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
  // Undo what test G does to the shared simulated browser.
  history.replaceState({}, '', '/')
  document.cookie = 'x=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
  document.title = ''
})

describe('the practice partner on the real private page, clicked through', { timeout: 30_000 }, () => {
  it('A: with claude.ai storage, the talk is never saved or sent anywhere else', async () => {
    const user = newPerson(w)
    installClaude(w, { db: true, reply: makeAi() })
    await loadPage(held)
    // The partner screen is the last entry in the contents list and in Previous/Next.
    const entries = [...document.querySelectorAll('nav.toc > ol > li > button.toc-link')].map((b) => b.textContent)
    expect(entries.at(-1)).toBe('Practice partner')
    await openPartner(user)
    expect(document.activeElement).toBe(document.getElementById('practice-partner'))
    expect(document.querySelector('[aria-current="page"]')!.textContent).toBe('Practice partner')
    expect(page().getByText(/not a real manager or interviewer/)).toBeTruthy()
    expect(page().getByText(/a reload clears the talk/)).toBeTruthy()

    await playTalk(user, w)
    await doRealSaves(user, w)

    // The recorders work: the real saves did reach claude.ai storage.
    await waitFor(() => expect(JSON.stringify(w.dbWrites)).toContain('gvnmark-9917'))
    expect(JSON.stringify(w.dbWrites)).toContain(QUIZ_OPTION)
    expect(w.dbWrites.every((d) => d.path.startsWith('data/users/user-1/visit-'))).toBe(true)

    await closePage(held)
    expectNoPartnerText(w)
    expectTextOnlyWhereAllowed(w)
  })

  it('B: without claude.ai storage (browser fallback), the talk is never saved or sent anywhere else', async () => {
    const user = newPerson(w)
    installClaude(w, { db: false, reply: makeAi() })
    await loadPage(held)
    expect(page().getByRole('alert').textContent).toContain('did not connect')
    await openPartner(user)
    await playTalk(user, w)
    await doRealSaves(user, w)

    // The recorders work: the real saves did reach the browser fallback.
    await waitFor(() => expect(JSON.stringify(w.local)).toContain('gvnmark-9917'))
    expect(JSON.stringify(w.local)).toContain(QUIZ_OPTION)
    expect(localStorage.getItem('reason-room:place')).toBeTruthy()
    expect(w.dbWrites).toEqual([])

    await closePage(held)
    expectNoPartnerText(w)
    expectTextOnlyWhereAllowed(w)
  })

  it('C: after a reload, the talk and the notes are gone, and the remembered place is only the screen name', async () => {
    const user = newPerson(w)
    installClaude(w, { db: true, reply: makeAi() })
    await loadPage(held)
    await openPartner(user)
    await playTalk(user, w)
    await doRealSaves(user, w)
    await closePage(held)
    expectNoPartnerText(w)
    expectTextOnlyWhereAllowed(w)

    installClaude(w, { db: true, reply: makeAi() })
    await loadPage(held)
    // The page remembers the last screen, which was the partner screen: it is back at its start.
    await waitFor(() => expect(document.getElementById('practice-partner')!.hidden).toBe(false))
    expect(partner().getByRole('heading', { name: 'Pick a situation' })).toBeTruthy()
    expect(document.body.textContent).not.toContain(MARK)
    await user.click(partner().getByRole('radio', { name: 'My own situation' }))
    expect((partner().getByRole('textbox', { name: 'Write the listener, your request and your facts' }) as HTMLTextAreaElement).value).toBe('')
    expect(document.body.textContent).not.toContain(MARK)
    expect(w.samples).toHaveLength(6) // the reload asked nothing new

    await closePage(held)
    expectNoPartnerText(w)
  })

  it('D: when the AI is not available, there is no partner screen, and a remembered partner place falls back', async () => {
    localStorage.setItem('reason-room:place', 'practice-partner')
    installClaude(w, { db: true, noSample: true })
    await loadPage(held)
    expect(document.getElementById('practice-partner')).toBeNull()
    expect(toc().queryByRole('button', { name: 'Practice partner' })).toBeNull()
    // The first lesson is shown instead.
    const first = document.querySelector('article')!
    expect(first.hidden).toBe(false)
    })

  it('E: Start a new talk asks first, Cancel keeps the talk, and clearing leaves nothing; focus goes to the start', async () => {
    const user = newPerson(w)
    installClaude(w, { db: true, reply: makeAi() })
    await loadPage(held)
    await openPartner(user)
    await user.click(button(partner(), 'Start the talk')) // the first given case
    expect(partner().queryByRole('button', { name: 'Start a new talk' })).toBeTruthy()
    const box = partner().getByRole('textbox', { name: 'Your message' })
    await user.type(box, SAY[0]!)
    await pressAsking(user, w, button(partner(), 'Send'))
    await partner().findByText(PARTNER[0]!, { selector: 'li span' })
    await user.click(button(partner(), 'Start a new talk'))
    const confirm = button(partner(), 'Clear this talk and start again?')
    expect(document.activeElement).toBe(confirm)
    await user.click(button(partner(), 'Cancel'))
    expect(partner().getByText(PARTNER[0]!, { selector: 'li span' })).toBeTruthy() // still there
    await user.click(button(partner(), 'Start a new talk'))
    await user.click(button(partner(), 'Clear this talk and start again?'))
    expect(partner().queryByText(PARTNER[0]!, { selector: 'li span' })).toBeNull()
    expect(document.body.textContent).not.toContain(MARK)
    expect(document.activeElement).toBe(partner().getByRole('heading', { name: 'Pick a situation' }))
  })

  it('F: a reply that comes after a new talk is dropped', async () => {
    const user = newPerson(w)
    let release!: (r: { text: string }) => void
    installClaude(w, { db: true, reply: () => new Promise((res) => (release = res)) })
    await loadPage(held)
    await openPartner(user)
    await user.click(button(partner(), 'Start the talk'))
    await user.type(partner().getByRole('textbox', { name: 'Your message' }), SAY[0]!)
    await pressAsking(user, w, button(partner(), 'Send'))
    // While waiting: the box is locked and Send cannot be pressed twice.
    expect(partner().getByRole('button', { name: 'Waiting for the partner…' }).hasAttribute('disabled')).toBe(true)
    await user.click(button(partner(), 'Start a new talk'))
    await user.click(button(partner(), 'Clear this talk and start again?'))
    release({ text: `${MARK}-late-reply` })
    await new Promise<void>((done) => setTimeout(done, 30))
    expect(document.body.textContent).not.toContain(MARK)
    expect(w.samples).toHaveLength(1)
  })

  it('H: a reply that arrives while she is on a lesson is in the talk once when she returns, and focus stays on the lesson', async () => {
    const user = newPerson(w)
    let release!: (r: { text: string }) => void
    installClaude(w, { db: true, reply: () => new Promise((res) => (release = res)) })
    await loadPage(held)
    await openPartner(user)
    await user.click(button(partner(), 'Start the talk'))
    await user.type(partner().getByRole('textbox', { name: 'Your message' }), SAY[0]!)
    await pressAsking(user, w, button(partner(), 'Send'))
    await user.click(toc().getByRole('button', { name: 'Write one argument' }))
    await waitFor(() => expect(document.getElementById('u4-08')!.hidden).toBe(false))
    const lessonEl = document.getElementById('u4-08')!
    expect(document.activeElement).toBe(lessonEl)
    release({ text: PARTNER[0]! })
    await waitFor(() => expect(partner().getAllByText(PARTNER[0]!, { selector: 'li span' })).toHaveLength(1))
    expect(document.activeElement).toBe(lessonEl) // focus was not pulled away
    expect(lessonEl.hidden).toBe(false)
    await openPartner(user)
    expect(partner().getAllByText(PARTNER[0]!, { selector: 'li span' })).toHaveLength(1)
    expect(partner().getAllByText(SAY[0]!, { selector: 'li span' })).toHaveLength(1)
    expect(w.samples).toHaveLength(1)
  })

  // Each case does one thing a leaking page could do. The checks must then name the place.
  it.each([
    ['localWrites', () => localStorage.setItem('x', SAY[0]!)],
    ['sessionWrites', () => sessionStorage.setItem('x', MARK)],
    ['cookieWrites', () => void (document.cookie = `x=${encodeURIComponent(SAY[1]!)}`)],
    ['urlChanges', () => history.pushState({}, '', `/?q=${encodeURIComponent(MARK)}`)],
    ['network', () => void fetch(`https://example.invalid/?q=${MARK}`).catch(() => {})],
    ['downloads', () => w.downloads.push({ filename: 'x.md', data: PARTNER[0]! })],
    ['dbWrites', () => w.dbWrites.push({ path: 'p', data: { talk: DECISION } })],
    ['storedDocs', () => w.docs.set('p', { talk: SAY[2]! })],
    ['title', () => void (document.title = `Reason Room ${MARK}`)],
  ] as [string, () => void][])('G: the recorders would catch a leak into %s', (place, leak) => {
    expect(placesHolding(w), 'a clean world has no leak').toEqual([])
    leak()
    expect(placesHolding(w)).toContain(place)
  })
})
