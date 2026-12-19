// Tests for "My own problem" on the page. All text here is invented; never use a real case.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import { emptyProgress, mergeProgress, recordAnswer, type SavedWriting } from '../progress/model.ts'
import { progressReport, readBackup } from '../progress/report.ts'
import { browserStore, type NewRecords } from '../progress/store.ts'
import { Writing } from './App.tsx'
import { OwnProblemView } from './OwnProblem.tsx'
import { askedKey, createOwnController, OWN_ANSWER_MAX, OWN_CONTEXT_MAX, OWN_NOTE, ownCopyText, showOwnSwitch, type AskOwn, type OwnDeps, type OwnState } from './own-problem-state.ts'

const bundle = loadContent(join(import.meta.dirname, '..', '..', 'content'))
const task = bundle.lessons.flatMap((l) => l.writing).find((t) => t.id === 'u4-08-w1')!
const read = (...p: string[]) => readFileSync(join(import.meta.dirname, '..', ...p), 'utf8')
const noSave = () => Promise.reject(new Error('must not be called'))
const ask = () => Promise.resolve('## Logic\n## English')

describe('the own-problem switch', () => {
  it('shows only when the task has the block and the page can ask the AI', () => {
    expect(task.own_problem?.checklist).toHaveLength(6)
    expect(showOwnSwitch(task, ask)).toBe(true)
    expect(showOwnSwitch(task, undefined)).toBe(false)
    expect(showOwnSwitch({}, ask)).toBe(false)
  })

  it('is absent from the public Writing view, and present on the private one', () => {
    const view = (aiFeedbackOwn?: typeof ask) => renderToString(createElement(Writing, { task, onSave: noSave, release: 'r1', aiFeedback: ask, aiFeedbackOwn }))
    const pub = view()
    expect(pub).not.toMatch(/My own problem|The given case|Your reader, their question|Copy my text/)
    expect(pub).toContain('Writing task')
    const priv = view(ask)
    expect(priv).toContain('My own problem')
    expect(priv).toContain('The given case')
    // The given case is still the default.
    expect(priv).toContain('Daniel Reyes')
  })

  it('is not wired in the public app, and is wired in the private page', () => {
    expect(read('public', 'main.tsx')).not.toMatch(/aiFeedbackOwn/)
    expect(read('private', 'main.tsx')).toMatch(/extras\.aiFeedbackOwn/)
  })
})

describe('own mode keeps nothing', () => {
  it('has the agreed limits and note', () => {
    expect(OWN_CONTEXT_MAX).toBe(2000)
    expect(OWN_ANSWER_MAX).toBe(4000)
    expect(OWN_NOTE).toMatch(/^Not saved\. Copy your text if you want to keep it\./)
    expect(OWN_NOTE).toMatch(/sends both boxes to Claude/)
  })

  it('uses the task label as the copy heading', () => {
    expect(ownCopyText('c', 'a', 'Your issue, what you noted, and your sources')).toBe('Your issue, what you noted, and your sources:\nc\n\nMy answer:\na')
  })

  it('copies both boxes', () => {
    expect(ownCopyText('facts here', 'my answer')).toBe('Your reader, their question, and your facts:\nfacts here\n\nMy answer:\nmy answer')
  })

  it('has no way to save: the own-problem code never touches save, stores, storage or export', () => {
    for (const file of ['OwnProblem.tsx', 'own-problem-state.ts']) {
      const code = read('ui', file).replace(/\/\/.*$/gm, '').replace(/useSyncExternalStore/g, 'useSync')
      expect(code).not.toMatch(/onSave|onWriting|\bstore\b|Store|localStorage|sessionStorage|indexedDB|exportProgress|downloads|progress/i)
      // The only imports are React, the Markdown renderer, the task type, and its own state file.
      const allowed = ['react', 'react-markdown', '../content/types.ts', './own-problem-state.ts']
      for (const m of code.matchAll(/^import .* from '(.*)'/gm)) expect(allowed).toContain(m[1])
    }
    // The private page passes it a function that only asks the AI.
    expect(read('private', 'main.tsx')).toMatch(/aiFeedbackOwn = async \(checklist, context, answer\) =>/)
  })

  it('does not let the Writing component pass save into the own-problem flow', () => {
    const app = read('ui', 'App.tsx')
    expect(app).toMatch(/useOwnProblem\(task, aiFeedbackOwn\)/)
    expect(app).not.toMatch(/useOwnProblem\([^)]*(onSave|saved)/)
    expect(app).not.toMatch(/<OwnProblemView[^>]*(onSave|saved)/)
  })
})

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)))
  return { promise, resolve, reject }
}
const flush = () => new Promise((r) => setTimeout(r, 0))

/** A controller whose AI calls and clipboard the test controls. */
function setup(over: Partial<OwnDeps> = {}) {
  const calls: { checklist: string[]; context: string; answer: string; d: ReturnType<typeof deferred<string>> }[] = []
  const ask: AskOwn = (checklist, context, answer) => {
    const d = deferred<string>()
    calls.push({ checklist, context, answer, d })
    return d.promise
  }
  const ctl = createOwnController(() => ({ ask, checklist: ['one', 'two'], writeText: () => Promise.resolve(), ...over }))
  return { ctl, calls }
}

describe('own-problem controller: stale replies', () => {
  it('uses a reply that is still the newest', async () => {
    const { ctl, calls } = setup()
    ctl.setAnswer('my answer')
    ctl.getFeedback()
    expect(ctl.getState().feedback.state).toBe('waiting')
    calls[0].d.resolve('## Logic\nok')
    await flush()
    expect(ctl.getState().feedback).toMatchObject({ state: 'done', text: '## Logic\nok' })
  })

  it('drops a reply that arrives after a mode switch', async () => {
    const { ctl, calls } = setup()
    ctl.setMode('own')
    ctl.setAnswer('a')
    ctl.getFeedback()
    ctl.setMode('given')
    expect(ctl.getState().feedback.state).toBe('idle')
    calls[0].d.resolve('late reply')
    await flush()
    expect(ctl.getState().feedback.state).toBe('idle')
    ctl.setMode('own')
    expect(ctl.getState().feedback.state).toBe('idle')
  })

  it('drops the older reply when a newer request was made, and an old error too', async () => {
    const { ctl, calls } = setup()
    ctl.setAnswer('a')
    ctl.getFeedback()
    ctl.getFeedback()
    calls[0].d.resolve('old reply')
    await flush()
    expect(ctl.getState().feedback.state).toBe('waiting')
    calls[1].d.resolve('new reply')
    await flush()
    expect(ctl.getState().feedback).toMatchObject({ state: 'done', text: 'new reply' })
    ctl.getFeedback()
    ctl.getFeedback()
    calls[2].d.reject(new Error('old failure'))
    await flush()
    expect(ctl.getState().feedback.state).toBe('waiting')
  })

  it('drops a reply that arrives after unmount', async () => {
    const { ctl, calls } = setup()
    ctl.setAnswer('a')
    ctl.getFeedback()
    ctl.unmount()
    calls[0].d.resolve('too late')
    await flush()
    expect(ctl.getState().feedback.state).toBe('waiting')
  })

  it('resolveFeedback ignores a token that is not the latest', () => {
    const { ctl } = setup()
    const first = ctl.requestFeedback()!
    const second = ctl.requestFeedback()!
    ctl.resolveFeedback(first.token, { text: 'x' })
    expect(ctl.getState().feedback.state).toBe('waiting')
    ctl.resolveFeedback(second.token, { error: 'boom' })
    expect(ctl.getState().feedback).toMatchObject({ state: 'error', text: 'boom' })
  })

  it('shows an error when the ask function throws at once', () => {
    const ctl = createOwnController(() => ({ ask: () => { throw new Error('no AI') }, checklist: ['c'] }))
    ctl.setAnswer('a')
    ctl.getFeedback()
    expect(ctl.getState().feedback).toMatchObject({ state: 'error', text: 'no AI' })
  })

  it('does nothing without an ask function or a checklist', () => {
    const ctl = createOwnController(() => ({}))
    expect(ctl.requestFeedback()).toBeUndefined()
    expect(ctl.getState().feedback.state).toBe('idle')
  })

  it('marks feedback as old when only the context changes, or only the answer', async () => {
    const { ctl, calls } = setup()
    ctl.setContext('facts')
    ctl.setAnswer('answer')
    ctl.getFeedback()
    calls[0].d.resolve('reply')
    await flush()
    const asked = ctl.getState().feedback.key
    expect(asked).toBe(askedKey('facts', 'answer'))
    expect(askedKey(ctl.getState().context, ctl.getState().answer)).toBe(asked)
    ctl.setContext('facts changed')
    expect(askedKey(ctl.getState().context, ctl.getState().answer)).not.toBe(asked)
    ctl.setContext('facts')
    expect(askedKey(ctl.getState().context, ctl.getState().answer)).toBe(asked)
    ctl.setAnswer('answer changed')
    expect(askedKey(ctl.getState().context, ctl.getState().answer)).not.toBe(asked)
    // The screen shows the "earlier version" note exactly when the keys differ.
    expect(askedKey('a', 'bc')).not.toBe(askedKey('ab', 'c'))
  })
})

describe('own-problem controller: limits', () => {
  it('cuts both fields at the limits', () => {
    const { ctl } = setup()
    ctl.setContext('c'.repeat(OWN_CONTEXT_MAX + 50))
    ctl.setAnswer('a'.repeat(OWN_ANSWER_MAX + 50))
    expect(ctl.getState().context).toHaveLength(OWN_CONTEXT_MAX)
    expect(ctl.getState().answer).toHaveLength(OWN_ANSWER_MAX)
  })

  it('sends at most the limits, even if the state were longer', () => {
    const { ctl, calls } = setup()
    ctl.setContext('c'.repeat(OWN_CONTEXT_MAX + 50))
    ctl.setAnswer('a'.repeat(OWN_ANSWER_MAX + 50))
    ctl.getFeedback()
    expect(calls[0].context).toHaveLength(OWN_CONTEXT_MAX)
    expect(calls[0].answer).toHaveLength(OWN_ANSWER_MAX)
    expect(calls[0].checklist).toEqual(['one', 'two'])
  })
})

describe('own-problem controller: Copy', () => {
  it('shows Copied, and the copied text has both boxes', async () => {
    const written: string[] = []
    const { ctl } = setup({ writeText: (t) => (written.push(t), Promise.resolve()) })
    ctl.setContext('facts')
    ctl.setAnswer('answer')
    ctl.copyText()
    await flush()
    expect(written).toEqual([ownCopyText('facts', 'answer')])
    expect(ctl.getState().copy).toBe('done')
  })

  it('uses the task label in the copied heading', async () => {
    const written: string[] = []
    const { ctl } = setup({ contextLabel: 'Your issue, what you noted, and your sources', writeText: (t) => (written.push(t), Promise.resolve()) })
    ctl.setContext('facts')
    ctl.setAnswer('answer')
    ctl.copyText()
    await flush()
    expect(written[0]).toMatch(/^Your issue, what you noted, and your sources:\nfacts/)
  })

  it('shows the failure message when the clipboard rejects, throws, or is missing', async () => {
    for (const writeText of [() => Promise.reject(new Error('denied')), () => { throw new Error('sync') }, undefined]) {
      const { ctl } = setup({ writeText })
      ctl.setAnswer('a')
      ctl.copyText()
      await flush()
      expect(ctl.getState().copy).toBe('failed')
    }
  })

  it('clears Copied when the context or the answer changes', async () => {
    const { ctl } = setup()
    ctl.setAnswer('a')
    ctl.copyText()
    await flush()
    expect(ctl.getState().copy).toBe('done')
    ctl.setContext('new facts')
    expect(ctl.getState().copy).toBe('idle')
    ctl.copyText()
    await flush()
    expect(ctl.getState().copy).toBe('done')
    ctl.setAnswer('b')
    expect(ctl.getState().copy).toBe('idle')
  })

  it('ignores a clipboard result that finishes after the text changed', async () => {
    const d = deferred<void>()
    const { ctl } = setup({ writeText: () => d.promise })
    ctl.setAnswer('first')
    ctl.copyText()
    ctl.setAnswer('second')
    d.resolve()
    await flush()
    expect(ctl.getState().copy).toBe('idle')
    // Same for a late failure.
    const e = deferred<void>()
    const two = setup({ writeText: () => e.promise })
    two.ctl.setAnswer('first')
    two.ctl.copyText()
    two.ctl.setContext('more')
    e.reject(new Error('late'))
    await flush()
    expect(two.ctl.getState().copy).toBe('idle')
  })

  it('ignores an older copy that finishes after a newer one for the same text', async () => {
    // Older succeeds after the newer one failed: the newer failure stands.
    const a1 = deferred<void>()
    const a2 = deferred<void>()
    const queueA = [a1, a2]
    const A = setup({ writeText: () => queueA.shift()!.promise })
    A.ctl.setAnswer('same')
    A.ctl.copyText()
    A.ctl.copyText()
    a2.reject(new Error('newer fails'))
    await flush()
    expect(A.ctl.getState().copy).toBe('failed')
    a1.resolve()
    await flush()
    expect(A.ctl.getState().copy).toBe('failed')
    // Older fails after the newer one succeeded: the newer success stands.
    const b1 = deferred<void>()
    const b2 = deferred<void>()
    const queueB = [b1, b2]
    const B = setup({ writeText: () => queueB.shift()!.promise })
    B.ctl.setAnswer('same')
    B.ctl.copyText()
    B.ctl.copyText()
    b2.resolve()
    await flush()
    expect(B.ctl.getState().copy).toBe('done')
    b1.reject(new Error('older fails'))
    await flush()
    expect(B.ctl.getState().copy).toBe('done')
  })
})

describe('own-mode feedback is rendered safely', () => {
  it('drops links, images and raw HTML from a hostile reply', () => {
    const hostile = [
      '## Logic',
      '[click me](http://evil.example/steal) and <a href="http://evil2.example">raw link</a>',
      '![pixel](http://evil.example/p.png)',
      '<script>alert(1)</script>',
      '<img src=x onerror="alert(2)">',
      '<b onclick="alert(3)">bold html</b>',
      '## English',
      'No corrections.',
    ].join('\n\n')
    const own = {
      available: true, active: true, mode: 'own', setMode() {}, context: 'c', setContext() {}, answer: 'a', setAnswer() {}, ticked: [], setTicked() {},
      hintsShown: 0, setHintsShown() {}, getFeedback() {}, copy: 'idle', copyText() {},
      feedback: { state: 'done', text: hostile, key: askedKey('c', 'a') },
    } as OwnState
    const html = renderToString(createElement(OwnProblemView, { task, own }))
    const feedback = html.slice(html.indexOf('class="feedback"'))
    expect(feedback).toContain('click me')
    expect(feedback).toContain('Logic')
    expect(feedback).not.toMatch(/<a[\s>]|<img|<script|<b[\s>]|onerror|onclick|href=|src=/i)
    expect(feedback).not.toContain('evil')
    // The own problem part itself has no link or image either (apart from nothing).
    expect(html).not.toMatch(/<a[\s>]|<img|<script/i)
  })
})

describe('own mode keeps nothing at run time', () => {
  const MARK_CONTEXT = 'Zorblax Pemberton wants a Sunday rota'
  const MARK_ANSWER = 'my invented own answer about kiln schedules'

  it('never reaches a store, an onSave, the export or the backup', async () => {
    const asked: string[] = []
    const ctl = createOwnController(() => ({
      checklist: task.own_problem!.checklist,
      ask: (_c, context, answer) => (asked.push(context, answer), Promise.resolve('## Logic\nok\n## English\nNo corrections.')),
      writeText: () => Promise.resolve(),
    }))
    const writes: string[] = []
    const onSaveCalls: SavedWriting[] = []
    const storage = { getItem: () => null as string | null, setItem: (k: string, v: string) => void writes.push(`${k}=${v}`) }
    const store = browserStore(storage)
    const calls: unknown[] = []
    const spy = { ...store, add: (r: NewRecords) => (calls.push(r), store.add(r)) }

    // Own mode: type, ask, copy, switch back and forth.
    ctl.setMode('own')
    ctl.setContext(MARK_CONTEXT)
    ctl.setAnswer(MARK_ANSWER)
    ctl.getFeedback()
    await flush()
    ctl.copyText()
    await flush()
    ctl.setMode('given')
    ctl.setMode('own')
    expect(asked).toEqual([MARK_CONTEXT, MARK_ANSWER])
    expect(ctl.getState().feedback.state).toBe('done')
    // Nothing was written anywhere by that.
    expect(writes).toEqual([])
    expect(calls).toEqual([])

    // The given case: save a real answer through the real progress functions.
    const item = bundle.lessons.flatMap((l) => l.quiz)[0]
    const rec = recordAnswer(item, item.options[0].id, bundle.content_release)
    const w: SavedWriting = { task: task.id, task_version: task.version, text: 'A normal saved answer about the given case.', ticked: [0], at: '2026-12-16T10:00:00.000Z', release: bundle.content_release }
    const onSave = async (x: SavedWriting) => void onSaveCalls.push(x)
    await onSave(w)
    await spy.add({ answers: [rec], writing: [w] })
    expect(calls).toHaveLength(1)
    expect(writes.length).toBeGreaterThan(0)

    // Own mode again after the save, then export what was saved.
    ctl.setContext(MARK_CONTEXT + ' again')
    const loaded = (await store.load()).progress
    const report = progressReport(mergeProgress(loaded, { ...emptyProgress(), writing: [w], answers: [rec] }), bundle)
    expect(report).toContain('A normal saved answer')
    expect(report).toContain('## Backup data')
    const everything = [JSON.stringify(calls), JSON.stringify(onSaveCalls), writes.join('\n'), report, JSON.stringify(readBackup(report))].join('\n')
    for (const mark of ['Zorblax', 'kiln schedules']) expect(everything).not.toContain(mark)
  })
})
