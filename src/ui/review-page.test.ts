// @vitest-environment jsdom
//
// The daily review and the "earlier version" notes, on the real shared app in jsdom
// (a simulated browser, not a real one). The app is mounted with the browser store,
// as the public site does it. The schedule rules are tested in progress/review.test.ts.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fireEvent, waitFor, within } from '@testing-library/dom'
import { userEvent } from '@testing-library/user-event'
import { createElement, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import type { Answerable, ContentBundle } from '../content/types.ts'
import { readProgress, recordAnswer, type Progress, type SavedAnswer, type SavedWriting } from '../progress/model.ts'
import { browserStore } from '../progress/store.ts'
import { App, type Extras } from './App.tsx'
import { orderOptions } from './option-order.ts'

const bundle = loadContent(join(import.meta.dirname, '..', '..', 'content'))
const KEY = 'reason-room:progress'
let root: Root | undefined

async function mount(content: ContentBundle = bundle, extras?: Extras) {
  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root')!)
  root.render(createElement(App, { bundle: content, store: browserStore(), extras }))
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
  vi.useRealTimers()
})

const DAY = 86_400_000
const daysAgo = (n: number) => new Date(Date.now() - n * DAY)
const seed = (answers: SavedAnswer[], writing: SavedWriting[] = []) =>
  localStorage.setItem(KEY, JSON.stringify({ progress_format: 1, answers, writing } satisfies Progress))
const stored = () => readProgress(JSON.parse(localStorage.getItem(KEY) ?? 'null')).progress
const answerWith = (item: Answerable, ok: boolean, when: Date) => recordAnswer(item, item.options.find((o) => !!o.correct === ok)!.id, 'r0', when)

const toc = () => within(document.querySelector('nav.toc') as HTMLElement)
const review = () => within(document.getElementById('daily-review')!)
const reviewLink = () => toc().getByRole('button', { name: /^Daily review/ })
const lessonLink = (title: string) => within(document.querySelector('nav.toc') as HTMLElement).getAllByRole('button', { name: title })[0]
const lessonEl = (id: string) => within(document.getElementById(id)!)

/** The first 12 questions, from four lessons. All answered wrong 3 days ago, so all are ready. */
const twelve = bundle.lessons.slice(0, 4).flatMap((l) => l.quiz)
const seedTwelve = () => seed(twelve.map((q) => answerWith(q, false, daysAgo(3))))
const itemById = new Map<string, Answerable>(twelve.map((q) => [q.id, q]))

describe('the daily review in the contents and the header', () => {
  it('is always in the contents after the lessons, and says how many are ready', async () => {
    await mount()
    const entries = [...document.querySelectorAll('nav.toc > ol > li > button.toc-link')].map((b) => b.textContent)
    expect(entries.at(-1)).toBe('Daily review')
    expect(within(document.querySelector('header')!).queryByRole('button', { name: /Daily review/ })).toBeNull()
    await userEvent.setup().click(reviewLink())
    expect(review().getByText('Answer some questions in the lessons first. They come back here after 1, 3, 7 and 21 days.')).toBeTruthy()
    expect(document.getElementById('daily-review')!.hidden).toBe(false)
    expect(localStorage.getItem('reason-room:place')).toBe('daily-review')
    // Previous goes to the last lesson, and the count in Previous/Next includes the review.
    const nav = within(document.querySelector('nav.prev-next') as HTMLElement)
    expect(nav.getByText(`${entries.length} / ${entries.length}`)).toBeTruthy()
  })

  it('shows the number ready in the contents and in a header button, until the screen is open', async () => {
    seedTwelve()
    const user = userEvent.setup()
    await mount()
    expect(reviewLink().textContent).toBe('Daily review (12 ready)')
    const header = within(document.querySelector('header')!)
    await user.click(header.getByRole('button', { name: 'Daily review: 12 ready' }))
    expect(document.getElementById('daily-review')!.hidden).toBe(false)
    expect(header.queryByRole('button', { name: /Daily review/ })).toBeNull()
    await user.click(lessonLink('Where did this belief come from?'))
    expect(header.getByRole('button', { name: 'Daily review: 12 ready' })).toBeTruthy()
    // Previous/Next shows the same label: the last lesson's Next goes to the review.
    const bar = () => within(document.querySelector('nav.prev-next') as HTMLElement)
    await user.click(reviewLink())
    await user.click(bar().getByRole('button', { name: /^←/ }))
    expect(bar().getByRole('button', { name: 'Daily review (12 ready) →' })).toBeTruthy()
  })

  it('has no ready count and no header button when nothing is due', async () => {
    seed([answerWith(twelve[0], true, new Date())])
    await mount()
    expect(reviewLink().textContent).toBe('Daily review')
    expect(within(document.querySelector('header')!).queryByRole('button', { name: /Daily review/ })).toBeNull()
    await userEvent.setup().click(reviewLink())
    expect(review().getByText(/^Nothing is ready today\. The next question comes back on [A-Z][a-z]+ \d+\.$/)).toBeTruthy()
  })

  it('says so when every answered question is finished', async () => {
    // Right on day 0, 1, 4, 11, 32 ago... built from old dates: all five steps done long ago.
    const ago = [200, 199, 196, 189, 168]
    seed(ago.map((n) => answerWith(twelve[0], true, daysAgo(n))))
    await mount()
    await userEvent.setup().click(reviewLink())
    expect(review().getByText('You have finished reviewing every question you answered.')).toBeTruthy()
  })

  it('does not list outdated answers', async () => {
    const changed = structuredClone(bundle)
    changed.lessons[0].quiz[0].version += 1
    seed([answerWith(bundle.lessons[0].quiz[0], false, daysAgo(5))])
    await mount(changed)
    expect(reviewLink().textContent).toBe('Daily review')
  })

  it('learns that it is a new day when the page is shown again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 2, 1, 21, 0))
    seed([answerWith(twelve[0], true, new Date())])
    await mount()
    expect(reviewLink().textContent).toBe('Daily review')
    vi.setSystemTime(new Date(2026, 2, 2, 8, 0))
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(reviewLink().textContent).toBe('Daily review (1 ready)'))
  })
})

describe('a round of the daily review', () => {
  /** Answers the question on screen: the right option, or a wrong one. */
  async function answerCurrent(user: ReturnType<typeof userEvent.setup>, id: string, ok: boolean) {
    const item = itemById.get(id)!
    const option = item.options.find((o) => !!o.correct === ok)!
    await user.click(review().getByRole('radio', { name: option.text }))
  }

  // Written by hand. All 12 questions were answered wrong the same day, so all are equally late and come in ID order.
  // The first 10 are taken. Then the order avoids two from one lesson in a row: from the lessons that differ from the
  // last one, the lesson with the most questions left goes next (the earliest of equals).
  const ROUND_1 = ['u1-01-q1', 'u1-02-q1', 'u1-03-q1', 'u1-01-q2', 'u1-02-q2', 'u1-03-q2', 'u1-01-q3', 'u1-02-q3', 'u1-03-q3', 'u1-04-q1']
  const ROUND_2 = ['u1-04-q2', 'u1-04-q3'] // the two left, from one lesson, so they must be next to each other

  it('runs one full round of 10: one question at a time, saved answers, the end screen, another round', async () => {
    seedTwelve()
    const user = userEvent.setup()
    await mount()
    const ids = ROUND_1
    await user.click(reviewLink())
    expect(review().getByText('12 questions are ready.')).toBeTruthy()
    await user.click(review().getByRole('button', { name: 'Start review' }))

    for (let i = 0; i < 10; i++) {
      expect(review().getByText(`Question ${i + 1} of 10`)).toBeTruthy()
      // one question only, with nothing chosen before and no "Try again"
      expect(review().getAllByRole('radio')).toHaveLength(itemById.get(ids[i])!.options.length)
      expect(review().getAllByRole('radio').every((r) => !(r as HTMLInputElement).checked)).toBe(true)
      expect(review().queryByRole('button', { name: 'Try again' })).toBeNull()
      expect(review().queryByRole('button', { name: /Next question|Finish/ })).toBeNull()
      const ok = i < 8
      await answerCurrent(user, ids[i], ok)
      // the same explanations as in the lesson, then when it comes back
      expect(review().getAllByText(/.+/, { selector: 'p.why' }).length).toBeGreaterThan(0)
      expect(review().getByRole('status').textContent).toBe(ok ? 'This question comes back in 3 days.' : 'This question comes back tomorrow.')
      expect(review().queryByRole('button', { name: 'Try again' })).toBeNull()
      expect(review().getByRole('button', { name: 'Open the lesson' })).toBeTruthy()
      await user.click(review().getByRole('button', { name: i === 9 ? 'Finish' : 'Next question' }))
    }
    expect(review().getByText('You got 8 of 10 right.')).toBeTruthy()
    expect(review().getByText('2 more are ready.')).toBeTruthy()

    // The answers were saved like any other answers.
    await waitFor(() => expect(stored().answers).toHaveLength(22))
    const saved = stored().answers.filter((a) => a.release !== 'r0')
    expect(saved.map((a) => a.item).sort()).toEqual([...ids].sort())
    expect(saved.filter((a) => a.correct)).toHaveLength(8)

    await user.click(review().getByRole('button', { name: 'Start another round' }))
    expect(review().getByText('Question 1 of 2')).toBeTruthy()
    const next = ROUND_2
    for (let i = 0; i < 2; i++) {
      await answerCurrent(user, next[i], true)
      await user.click(review().getByRole('button', { name: i === 1 ? 'Finish' : 'Next question' }))
    }
    expect(review().getByText('You got 2 of 2 right.')).toBeTruthy()
    expect(review().queryByRole('button', { name: /Start/ })).toBeNull()
    expect(review().getByText(/^Nothing is ready today\./)).toBeTruthy()
    expect(reviewLink().textContent).toBe('Daily review')
  })

  it('after a reload in the middle, answered questions are no longer ready', async () => {
    seedTwelve()
    const user = userEvent.setup()
    await mount()
    const ids = ROUND_1
    await user.click(reviewLink())
    await user.click(review().getByRole('button', { name: 'Start review' }))
    for (let i = 0; i < 3; i++) {
      await answerCurrent(user, ids[i], true)
      await user.click(review().getByRole('button', { name: 'Next question' }))
    }
    await waitFor(() => expect(stored().answers).toHaveLength(15))
    root!.unmount()
    await mount()
    expect(reviewLink().textContent).toBe('Daily review (9 ready)')
    await user.click(reviewLink())
    expect(review().getByText('9 questions are ready.')).toBeTruthy()
    expect(review().queryByText(/Question \d+ of/)).toBeNull()
  })

  it('keeps a half-done round while she moves around, and "Open the lesson" goes to the question', async () => {
    seedTwelve()
    const user = userEvent.setup()
    await mount()
    const ids = ROUND_1
    await user.click(reviewLink())
    await user.click(review().getByRole('button', { name: 'Start review' }))
    await answerCurrent(user, ids[0], false)
    await user.click(review().getByRole('button', { name: 'Next question' }))
    expect(review().getByText('Question 2 of 10')).toBeTruthy()

    await user.click(lessonLink('Notice when a feeling is doing the thinking'))
    expect(document.getElementById('daily-review')!.hidden).toBe(true)
    await user.click(reviewLink())
    expect(document.getElementById('daily-review')!.hidden).toBe(false)
    expect(review().getByText('Question 2 of 10')).toBeTruthy()

    // Answer question 2, then open its lesson, then come back to the round.
    await answerCurrent(user, ids[1], true)
    const lessonId = ids[1].slice(0, 5)
    await user.click(review().getByRole('button', { name: 'Open the lesson' }))
    expect(document.getElementById('daily-review')!.hidden).toBe(true)
    expect(document.getElementById(lessonId)!.hidden).toBe(false)
    await user.click(reviewLink())
    expect(review().getByText('Question 2 of 10')).toBeTruthy()
    expect(review().getByRole('button', { name: 'Next question' })).toBeTruthy()
  })

  it('gives the lesson and the review separate radio groups for the same question', async () => {
    seedTwelve()
    const user = userEvent.setup()
    await mount()
    const ids = ROUND_1
    const id = ids[0]
    const item = itemById.get(id)!
    const lessonId = id.slice(0, 5)
    const right = item.options.find((o) => o.correct)!
    const wrong = item.options.find((o) => !o.correct)!
    // In the lesson her seeded wrong answer is shown as picked.
    const wrongInLesson = [...document.getElementById(lessonId)!.querySelectorAll<HTMLInputElement>('input[type=radio]')].find((r) => r.closest('label')!.textContent!.includes(wrong.text) && r.checked)
    expect(wrongInLesson).toBeTruthy()

    await user.click(reviewLink())
    await user.click(review().getByRole('button', { name: 'Start review' }))
    await user.click(review().getByRole('radio', { name: right.text }))
    expect((review().getByRole('radio', { name: right.text }) as HTMLInputElement).checked).toBe(true)
    // The lesson's own radio is still checked, so the two are not one group.
    expect(wrongInLesson!.checked).toBe(true)
    const groups = new Set([...document.querySelectorAll<HTMLInputElement>('input[type=radio]')].map((r) => r.name))
    expect(groups.has(id)).toBe(false)
    const lessonGroup = wrongInLesson!.name
    const reviewGroup = review().getByRole('radio', { name: right.text }).getAttribute('name')
    expect(lessonGroup).not.toBe(reviewGroup)

    // The other way round: "Try again" in the lesson and a new pick there leaves the review's pick alone.
    const fieldset = wrongInLesson!.closest('fieldset')!
    await user.click(within(fieldset).getByRole('button', { name: 'Try again', hidden: true }))
    const pick = [...fieldset.querySelectorAll<HTMLInputElement>('input[type=radio]')].find((r) => r.closest('label')!.textContent!.includes(wrong.text))!
    await user.click(pick)
    expect(pick.checked).toBe(true)
    expect((review().getByRole('radio', { name: right.text }) as HTMLInputElement).checked).toBe(true)
  })

  it('gives every question on the page its own radio group name, even the same question twice', async () => {
    await mount()
    const names = [...document.querySelectorAll<HTMLInputElement>('input[type=radio]')].map((r) => r.name)
    for (const fs of document.querySelectorAll('fieldset.choice')) {
      // all options of one question share one group
      expect(new Set([...fs.querySelectorAll<HTMLInputElement>('input[type=radio]')].map((r) => r.name)).size).toBe(1)
    }
    expect(new Set(names).size).toBe(document.querySelectorAll('fieldset.choice').length)
  })
})

describe('notes about an answer to an earlier version', () => {
  const lesson = bundle.lessons[0]
  const question = lesson.quiz[0]
  const flaw = bundle.flaws[0]
  const flawLesson = flaw.lesson
  const own = bundle.lessons.find((l) => l.id === 'u4-08')!
  const ownTask = own.writing[0]
  const OLD_TEXT = 'zzold-text: my first idea, written long ago'
  const oldWriting = (task = ownTask): SavedWriting => ({ task: task.id, task_version: task.version, text: OLD_TEXT, ticked: [0], at: new Date(2026, 0, 15, 12).toISOString(), release: 'r0' })
  const changed = () => {
    const c = structuredClone(bundle)
    c.lessons.find((l) => l.id === lesson.id)!.quiz[0].version = question.version + 1
    c.flaws.find((f) => f.id === flaw.id)!.version = flaw.version + 1
    c.lessons.find((l) => l.id === own.id)!.writing[0].version = ownTask.version + 1
    return c
  }
  const NOTE = /^You answered an earlier version of this (question|task) on January 15, 2026\. The (question|task) has changed since then\. Please answer it again\.$/
  const oldAnswer = (item: Answerable) => answerWith(item, true, new Date(2026, 0, 15, 12))

  it('tells her on a question, without showing the old choice', async () => {
    seed([oldAnswer(question)])
    await mount(changed())
    const note = lessonEl(lesson.id).getByText(NOTE)
    expect(note.textContent).toContain('this question')
    const fieldset = note.closest('fieldset')!
    expect(within(fieldset).queryByText(/Correct\./)).toBeNull()
    expect([...fieldset.querySelectorAll<HTMLInputElement>('input[type=radio]')].some((r) => r.checked || r.disabled)).toBe(false)
    expect(fieldset.querySelector('.why')).toBeNull()
    // The note goes away once she answers the new version.
    await userEvent.setup().click(within(fieldset).getByRole('radio', { name: question.options[0].text, hidden: true }))
    await waitFor(() => expect(within(fieldset).queryByText(NOTE)).toBeNull())
    expect(within(document.body).queryAllByText(NOTE, { exact: true }).filter((n) => n.closest('fieldset') === fieldset)).toHaveLength(0)
  })

  it('tells her on a flaw item', async () => {
    seed([oldAnswer(flaw)])
    await mount(changed())
    const note = lessonEl(flawLesson).getByText(NOTE)
    const fieldset = note.closest('fieldset')!
    expect(fieldset.textContent).toContain(flaw.options[0].text)
    expect(fieldset.querySelector('.why')).toBeNull()
    await userEvent.setup().click(within(fieldset).getByRole('radio', { name: flaw.options[0].text, hidden: true }))
    await waitFor(() => expect(within(fieldset).queryByText(NOTE)).toBeNull())
  })

  it('does not add a note when the answer is to the current version', async () => {
    seed([answerWith(question, true, new Date(2026, 0, 15, 12)), answerWith(flaw, true, new Date(2026, 0, 15, 12))], [oldWriting()])
    await mount()
    expect(document.body.textContent).not.toMatch(/earlier version/)
  })

  it('tells her on a writing task, with her old text closed and the box empty', async () => {
    seed([], [oldWriting()])
    await mount(changed())
    const section = lessonEl(own.id).getByText(NOTE).closest('section')!
    const box = within(section).getByRole('textbox', { name: 'Your answer', hidden: true }) as HTMLTextAreaElement
    expect(box.value).toBe('')
    const details = section.querySelector('details')!
    expect(details.open).toBe(false)
    expect(details.querySelector('summary')!.textContent).toBe('Your earlier answer')
    expect(details.textContent).toContain(OLD_TEXT)
    // The old text is shown as plain text only.
    expect(details.querySelector('p.pre-line')!.textContent).toBe(OLD_TEXT)
    // The note goes away once she saves an answer to the new version.
    const user = userEvent.setup()
    await user.click(lessonLink(own.title))
    await user.type(box, 'new answer')
    await user.click(within(section).getByRole('button', { name: 'Save my answer', hidden: true }))
    await waitFor(() => expect(within(section).queryByText(NOTE)).toBeNull())
    expect(section.querySelector('details')).toBeNull()
    expect(stored().writing.filter((w) => w.task_version === ownTask.version + 1)).toHaveLength(1)
    expect(stored().writing.filter((w) => w.task_version === ownTask.version)).toHaveLength(1) // the old one is kept
  })

  it('shows no note in "my own problem" mode', async () => {
    seed([], [oldWriting()])
    const user = userEvent.setup()
    await mount(changed(), { aiFeedbackOwn: () => Promise.resolve('x') })
    expect(lessonEl(own.id).getByText(NOTE)).toBeTruthy()
    await user.click(lessonEl(own.id).getByRole('button', { name: 'My own problem', hidden: true }))
    expect(lessonEl(own.id).queryByText(NOTE)).toBeNull()
    expect(document.getElementById(own.id)!.textContent).not.toContain(OLD_TEXT)
    await user.click(lessonEl(own.id).getByRole('button', { name: 'The given case', hidden: true }))
    expect(lessonEl(own.id).getByText(NOTE)).toBeTruthy()
  })
})

describe('the public app', () => {
  it('has no Import button and no Import code', async () => {
    await mount()
    expect(within(document.body).queryByRole('button', { name: /import/i })).toBeNull()
    expect(document.body.textContent).not.toMatch(/Import progress|Add them/)
    const publicMain = readFileSync(join(import.meta.dirname, '..', 'public', 'main.tsx'), 'utf8')
    expect(publicMain).not.toMatch(/import ?tool|ImportView|report\.ts/i)
  })
})

describe('focus in a round', () => {
  const ROUND = ['u1-01-q1', 'u1-02-q1', 'u1-03-q1', 'u1-01-q2', 'u1-02-q2', 'u1-03-q2', 'u1-01-q3', 'u1-02-q3', 'u1-03-q3', 'u1-04-q1']
  const heading = (n: number) => review().getByRole('heading', { name: `Question ${n} of 10` })

  it('moves focus to the question heading, then to the result, and never takes it when the round is not on screen', async () => {
    seedTwelve()
    const user = userEvent.setup()
    await mount()
    await user.click(reviewLink())
    expect(review().queryByRole('heading', { name: /Question/ })).toBeNull()
    await user.click(review().getByRole('button', { name: 'Start review' }))
    expect(document.activeElement).toBe(heading(1))

    for (let i = 0; i < 10; i++) {
      const item = itemById.get(ROUND[i])!
      await user.click(review().getByRole('radio', { name: item.options[0].text }))
      if (i === 1) {
        // Away from the round: the screen is hidden, and nothing in it may take focus.
        await user.click(lessonLink('Notice when a feeling is doing the thinking'))
        fireEvent(document, new Event('visibilitychange'))
        expect(document.getElementById('daily-review')!.contains(document.activeElement)).toBe(false)
        await user.click(reviewLink())
      }
      await user.click(review().getByRole('button', { name: i === 9 ? 'Finish' : 'Next question' }))
      if (i < 9) expect(document.activeElement).toBe(heading(i + 2))
    }
    const result = review().getByText(/^You got \d+ of 10 right\.$/)
    expect(document.activeElement).toBe(result)
    await user.click(review().getByRole('button', { name: 'Start another round' }))
    expect(document.activeElement).toBe(review().getByRole('heading', { name: 'Question 1 of 2' }))
  })

  it('does not move focus on the first draw of the screen', async () => {
    seedTwelve()
    await mount()
    expect(document.getElementById('daily-review')!.contains(document.activeElement)).toBe(false)
  })
})

describe('the order of the options on the page', () => {
  const lessonId = 'u1-01'
  const item = bundle.lessons[0].quiz[0]
  const shownTexts = () => [...document.getElementById(lessonId)!.querySelectorAll('fieldset')]
    .find((f) => f.textContent!.includes(item.options[0].text))!
    .querySelectorAll('label')

  it('shows the options in the repeatable order from the question ID, the same after a reload', async () => {
    await mount()
    const expected = orderOptions(item.options, item.id).map((o) => o.text)
    expect([...shownTexts()].map((l) => l.textContent!.trim())).toEqual(expected)
    root!.unmount()
    await mount()
    expect([...shownTexts()].map((l) => l.textContent!.trim())).toEqual(expected)
    // Most questions are no longer in the file order.
    const moved = bundle.lessons.flatMap((l) => l.quiz).filter((q) => orderOptions(q.options, q.id)[0].id !== q.options[0].id)
    expect(moved.length).toBeGreaterThan(10)
  })

  it('saves the option ID of the shuffled option she clicks', async () => {
    const user = userEvent.setup()
    await mount()
    const fieldset = [...document.getElementById(lessonId)!.querySelectorAll('fieldset')].find((f) => f.textContent!.includes(item.options[0].text))!
    const shown = orderOptions(item.options, item.id)
    const target = shown[2]
    await user.click(within(fieldset as HTMLElement).getByRole('radio', { name: target.text, hidden: true }))
    await waitFor(() => expect(stored().answers).toHaveLength(1))
    expect(stored().answers[0]).toMatchObject({ item: item.id, chose: target.id, correct: target.correct === true })
  })

  it('shows the same order in StrictMode, which draws everything twice', async () => {
    document.body.innerHTML = '<div id="root"></div>'
    root = createRoot(document.getElementById('root')!)
    root.render(createElement(StrictMode, null, createElement(App, { bundle, store: browserStore() })))
    await waitFor(() => expect(within(document.body).getByRole('heading', { name: 'Reason Room' })).toBeTruthy())
    expect([...shownTexts()].map((l) => l.textContent!.trim())).toEqual(orderOptions(item.options, item.id).map((o) => o.text))
  })

  it('keeps the order of a review question fixed while it is on screen', async () => {
    seedTwelve()
    const user = userEvent.setup()
    await mount()
    await user.click(reviewLink())
    await user.click(review().getByRole('button', { name: 'Start review' }))
    const texts = () => [...document.getElementById('daily-review')!.querySelectorAll('label')].map((l) => l.textContent!.trim())
    const before = texts()
    fireEvent(document, new Event('visibilitychange'))
    await user.click(lessonLink('Notice when a feeling is doing the thinking'))
    await user.click(reviewLink())
    expect(texts()).toEqual(before)
    expect(new Set(before)).toEqual(new Set(itemById.get('u1-01-q1')!.options.map((o) => o.text)))
  })
})
