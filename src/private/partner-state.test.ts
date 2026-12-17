// Tests for the practice partner's controller. All text here is invented.
import { describe, expect, it } from 'vitest'
import { PARTNER_CHECKLIST, SITUATIONS } from './partner-situations.ts'
import {
  canFinish,
  canStart,
  createPartnerController,
  PARTNER_NOTES_MAX,
  PARTNER_TURN_MAX,
  talkCopyText,
  type FeedbackRequest,
  type PartnerDeps,
  type PartnerRequest,
} from './partner-state.ts'

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)))
  return { promise, resolve, reject }
}
const tick = () => new Promise<void>((done) => setTimeout(done, 0))

/** A controller whose AI answers at once with "Q<n>?" for questions, "Decision." for the decision. */
function setup(over: Partial<PartnerDeps> = {}) {
  const partnerCalls: PartnerRequest[] = []
  const feedbackCalls: FeedbackRequest[] = []
  const written: string[] = []
  const deps: PartnerDeps = {
    askPartner: (req) => {
      partnerCalls.push(structuredClone(req))
      const n = req.turns.filter((t) => t.speaker === 'partner').length + 1
      return Promise.resolve(req.turnKind === 'decision' ? 'Not yet. I need more facts.' : `Question ${n}?`)
    },
    askFeedback: (req) => {
      feedbackCalls.push(structuredClone(req))
      return Promise.resolve('## Logic\nok\n## English\nNo corrections.')
    },
    writeText: (t) => (written.push(t), Promise.resolve()),
    ...over,
  }
  const c = createPartnerController(() => deps)
  c.setDeps(deps)
  return { c, deps, partnerCalls, feedbackCalls, written }
}

async function say(c: ReturnType<typeof createPartnerController>, text: string) {
  c.setDraft(text)
  c.send()
  await tick()
}

/** Starts the given manager case and plays n messages (opening first). */
async function play(c: ReturnType<typeof createPartnerController>, n: number) {
  c.start()
  for (let i = 0; i < n; i++) await say(c, `my message ${i + 1}`)
}

describe('stages', () => {
  it('moves setup, talking, deciding, decided, finished', async () => {
    const { c } = setup()
    expect(c.getState().stage).toBe('setup')
    c.start()
    expect(c.getState().stage).toBe('talking')
    await say(c, 'opening')
    expect(c.getState().stage).toBe('talking')
    await say(c, 'reply 1')
    expect(c.getState().stage).toBe('talking')
    await say(c, 'reply 2') // the third question is now asked
    expect(c.getState().stage).toBe('deciding')
    await say(c, 'reply 3')
    expect(c.getState().stage).toBe('decided')
    c.finish()
    expect(c.getState().stage).toBe('finished')
  })

  it('cannot start an own situation without notes, and the notes are limited in code', () => {
    const { c } = setup()
    c.setChoice('own')
    expect(canStart(c.getState())).toBe(false)
    c.start()
    expect(c.getState().stage).toBe('setup')
    c.setNotes('   ')
    expect(canStart(c.getState())).toBe(false)
    c.setNotes('x'.repeat(PARTNER_NOTES_MAX + 500))
    expect(c.getState().notes).toHaveLength(PARTNER_NOTES_MAX)
    c.setOwnRole('interviewer')
    c.start()
    expect(c.getState().stage).toBe('talking')
    expect(c.getState().situation?.role).toBe('interviewer')
    expect(c.getState().situation?.text).toHaveLength(PARTNER_NOTES_MAX)
  })

  it('ignores setup changes and sending once the talk has started', () => {
    const { c } = setup()
    c.start()
    c.setChoice('own')
    c.setNotes('late notes')
    expect(c.getState().choice).toBe('manager')
    expect(c.getState().notes).toBe('')
  })
})

describe('three questions, then the decision', () => {
  it('asks exactly three questions, then one decision, and the app (not the AI) decides which', async () => {
    const { c, partnerCalls } = setup()
    await play(c, 4)
    expect(partnerCalls.map((r) => r.turnKind)).toEqual(['question', 'question', 'question', 'decision'])
    const s = c.getState()
    expect(s.turns.map((t) => t.kind)).toEqual(['opening', 'question', 'reply', 'question', 'reply', 'question', 'reply', 'decision'])
    expect(s.turns.filter((t) => t.speaker === 'partner')).toHaveLength(4)
    expect(s.stage).toBe('decided')
  })

  it('stops after the decision: nothing more can be sent', async () => {
    const { c, partnerCalls } = setup()
    await play(c, 4)
    await say(c, 'one more')
    expect(partnerCalls).toHaveLength(4)
    expect(c.getState().turns).toHaveLength(8)
    expect(c.getState().draft).toBe('')
  })

  it('sends the whole talk so far with each call, in order', async () => {
    const { c, partnerCalls } = setup()
    await play(c, 2)
    expect(partnerCalls[1]!.turns).toEqual([
      { speaker: 'learner', text: 'my message 1' },
      { speaker: 'partner', text: 'Question 1?' },
      { speaker: 'learner', text: 'my message 2' },
    ])
    expect(partnerCalls[1]!.situation).toContain('Mr. Varga')
  })

  it('treats a decision of "no" as a normal end', async () => {
    const { c } = setup({ askPartner: (req) => Promise.resolve(req.turnKind === 'decision' ? 'No. The facts do not support it.' : 'Why?') })
    await play(c, 4)
    expect(c.getState().stage).toBe('decided')
    expect(canFinish(c.getState())).toBe(true)
    c.finish()
    expect(c.getState().stage).toBe('finished')
  })
})

describe('finishing early', () => {
  it('is not possible before she has replied to a question', async () => {
    const { c, feedbackCalls } = setup()
    c.start()
    c.finish()
    expect(c.getState().stage).toBe('talking')
    await say(c, 'opening only') // the partner has asked question 1, she has not answered it
    expect(canFinish(c.getState())).toBe(false)
    c.finish()
    expect(c.getState().stage).toBe('talking')
    expect(feedbackCalls).toHaveLength(0)
  })

  it('is possible after one reply, and asks for feedback on what she sent', async () => {
    const { c, feedbackCalls } = setup()
    await play(c, 2)
    expect(canFinish(c.getState())).toBe(true)
    c.finish()
    expect(c.getState().stage).toBe('finished')
    expect(c.getState().feedback.state).toBe('waiting')
    await tick()
    expect(c.getState().feedback.state).toBe('done')
    expect(feedbackCalls).toHaveLength(1)
    expect(feedbackCalls[0]!.checklist).toEqual(PARTNER_CHECKLIST)
    expect(feedbackCalls[0]!.turns.filter((t) => t.speaker === 'learner')).toHaveLength(2)
  })

  it('is not possible while the box holds an unsent draft, and never loses it', async () => {
    const { c, feedbackCalls } = setup()
    await play(c, 2)
    c.setDraft('half written')
    expect(canFinish(c.getState())).toBe(false)
    c.finish()
    expect(c.getState().stage).toBe('talking')
    expect(c.getState().draft).toBe('half written')
    expect(feedbackCalls).toHaveLength(0)
    c.setDraft('')
    expect(canFinish(c.getState())).toBe(true)
  })

  it('is not possible while a reply is awaited', async () => {
    const d = deferred<string>()
    const { c } = setup({ askPartner: () => d.promise })
    c.start()
    await say(c, 'a')
    expect(c.getState().request.state).toBe('waiting')
    expect(canFinish(c.getState())).toBe(false)
  })
})

describe('limits and double send', () => {
  it('cuts a turn at the limit in code, even for text that bypasses the HTML box', () => {
    const { c } = setup()
    c.start()
    c.setDraft('y'.repeat(PARTNER_TURN_MAX + 10))
    expect(c.getState().draft).toHaveLength(PARTNER_TURN_MAX)
  })

  it('does not send an empty or blank turn', async () => {
    const { c, partnerCalls } = setup()
    c.start()
    await say(c, '   \n ')
    expect(partnerCalls).toHaveLength(0)
  })

  it('ignores a second Send while the first is on its way, and the box is locked', async () => {
    const d = deferred<string>()
    const calls: PartnerRequest[] = []
    const { c } = setup({ askPartner: (r) => (calls.push(r), d.promise) })
    c.start()
    c.setDraft('hello there')
    c.send()
    c.send()
    c.setDraft('changed while waiting')
    expect(calls).toHaveLength(1)
    expect(c.getState().draft).toBe('hello there')
    d.resolve('Why?')
    await tick()
    expect(c.getState().turns).toHaveLength(2)
    expect(c.getState().turns[0]).toMatchObject({ speaker: 'you', kind: 'opening', text: 'hello there' })
  })

  it('asks for feedback once at a time', async () => {
    const d = deferred<string>()
    let calls = 0
    const { c } = setup({ askFeedback: () => (calls++, d.promise) })
    await play(c, 2)
    c.finish()
    c.requestFeedback()
    c.requestFeedback()
    expect(calls).toBe(1)
  })
})

describe('a failed call and Try again', () => {
  it('keeps her text, adds no turn, and never retries by itself', async () => {
    let calls = 0
    const { c } = setup({ askPartner: () => (calls++, Promise.reject(new Error('Too many requests right now.'))) })
    c.start()
    await say(c, 'my opening')
    await tick()
    expect(calls).toBe(1)
    const s = c.getState()
    expect(s.request).toEqual({ state: 'error', error: 'Too many requests right now.' })
    expect(s.draft).toBe('my opening')
    expect(s.turns).toEqual([])
    expect(s.stage).toBe('talking')
  })

  it('Try again sends the same text once and adds her turn only once', async () => {
    let fail = true
    const seen: PartnerRequest[] = []
    const { c } = setup({
      askPartner: (r) => {
        seen.push(structuredClone(r))
        return fail ? Promise.reject(new Error('Something went wrong.')) : Promise.resolve('Why do you think so?')
      },
    })
    c.start()
    await say(c, 'my opening')
    fail = false
    c.send() // Try again
    await tick()
    expect(seen).toHaveLength(2)
    expect(seen[1]).toEqual(seen[0])
    expect(c.getState().turns.map((t) => [t.speaker, t.text])).toEqual([
      ['you', 'my opening'],
      ['partner', 'Why do you think so?'],
    ])
    expect(c.getState().request.state).toBe('idle')
    expect(c.getState().draft).toBe('')
  })

  it('treats a throw before the promise, and an empty reply, as a failure with her text kept', async () => {
    const { c } = setup({
      askPartner: () => {
        throw new Error('broken')
      },
    })
    c.start()
    await say(c, 'text')
    expect(c.getState().request.error).toBe('broken')
    expect(c.getState().draft).toBe('text')
    c.setDeps({ askPartner: () => Promise.resolve('   ') })
    c.send()
    await tick()
    expect(c.getState().request.state).toBe('error')
    expect(c.getState().turns).toEqual([])
  })

  it('a failed decision keeps her last answer, and Finish stays closed until the box is cleared', async () => {
    let fail = false
    const { c, feedbackCalls } = setup({ askPartner: (r) => (r.turnKind === 'decision' && fail ? Promise.reject(new Error('Cancelled.')) : Promise.resolve('Why?')) })
    await play(c, 3)
    expect(c.getState().stage).toBe('deciding')
    fail = true
    await say(c, 'answer to the last question')
    expect(c.getState().request.state).toBe('error')
    expect(c.getState().draft).toBe('answer to the last question')
    expect(c.getState().stage).toBe('deciding')
    expect(canFinish(c.getState())).toBe(false)
    c.finish()
    expect(c.getState().stage).toBe('deciding')
    expect(c.getState().draft).toBe('answer to the last question')
    expect(feedbackCalls).toHaveLength(0)
    c.setDraft('') // she clears the box
    expect(canFinish(c.getState())).toBe(true)
    c.finish()
    expect(c.getState().stage).toBe('finished')
  })

  it('a failed ordinary answer also keeps Finish closed', async () => {
    let fail = false
    const { c } = setup({ askPartner: () => (fail ? Promise.reject(new Error('x')) : Promise.resolve('Why?')) })
    await play(c, 2)
    fail = true
    await say(c, 'a failed answer')
    expect(c.getState().draft).toBe('a failed answer')
    expect(canFinish(c.getState())).toBe(false)
    c.finish()
    expect(c.getState().stage).toBe('talking')
    expect(c.getState().draft).toBe('a failed answer')
  })

  it('a failed feedback call offers Try again, which asks again once', async () => {
    let calls = 0
    const { c } = setup({
      askFeedback: () => (++calls === 1 ? Promise.reject(new Error('Too many requests right now.')) : Promise.resolve('## Logic\nok\n## English\nfine')),
    })
    await play(c, 2)
    c.finish()
    await tick()
    expect(c.getState().feedback).toEqual({ state: 'error', error: 'Too many requests right now.' })
    expect(c.getState().turns).toHaveLength(4) // the talk is untouched
    c.requestFeedback() // Try again
    await tick()
    expect(calls).toBe(2)
    expect(c.getState().feedback.state).toBe('done')
    c.requestFeedback() // nothing to retry now
    expect(calls).toBe(2)
  })
})

describe('late replies are ignored', () => {
  it('after a new talk', async () => {
    const d = deferred<string>()
    const { c } = setup({ askPartner: () => d.promise })
    c.start()
    await say(c, 'hello')
    c.newTalk() // there is text (her draft is kept in the box), so it asks first
    expect(c.getState().confirmClear).toBe(true)
    c.confirmNewTalk()
    d.resolve('A late question?')
    await tick()
    const s = c.getState()
    expect(s.stage).toBe('setup')
    expect(s.turns).toEqual([])
    expect(s.request.state).toBe('idle')
  })

  it('after a late error too', async () => {
    const d = deferred<string>()
    const { c } = setup({ askPartner: () => d.promise })
    c.start()
    await say(c, 'hello')
    c.newTalk()
    c.confirmNewTalk()
    d.reject(new Error('late failure'))
    await tick()
    expect(c.getState().request).toEqual({ state: 'idle' })
  })

  it('after the page is closed (unmount)', async () => {
    const d = deferred<string>()
    const { c } = setup({ askPartner: () => d.promise })
    c.start()
    await say(c, 'hello')
    c.unmount()
    d.resolve('Too late?')
    await tick()
    expect(c.getState().turns).toEqual([])
    expect(c.getState().request.state).toBe('waiting')
  })

  it('a feedback reply after a new talk or after unmount is dropped', async () => {
    const d1 = deferred<string>()
    const a = setup({ askFeedback: () => d1.promise })
    await play(a.c, 2)
    a.c.finish()
    a.c.newTalk()
    a.c.confirmNewTalk()
    d1.resolve('## Logic\nx\n## English\ny')
    await tick()
    expect(a.c.getState().feedback.state).toBe('idle')
    expect(a.c.getState().stage).toBe('setup')

    const d2 = deferred<string>()
    const b = setup({ askFeedback: () => d2.promise })
    await play(b.c, 2)
    b.c.finish()
    b.c.unmount()
    d2.resolve('## Logic\nx\n## English\ny')
    await tick()
    expect(b.c.getState().feedback.state).toBe('waiting')
  })
})

describe('the clear confirmation', () => {
  it('starts again at once when there is nothing to clear', () => {
    const { c } = setup()
    c.start()
    c.newTalk()
    expect(c.getState().stage).toBe('setup')
    expect(c.getState().confirmClear).toBe(false)
  })

  it('asks first when there is text, can be cancelled, and then clears everything', async () => {
    const { c } = setup()
    c.setChoice('own')
    c.setNotes('my invented notes')
    c.start()
    await say(c, 'a')
    await say(c, 'b')
    c.finish()
    await tick()
    c.newTalk()
    expect(c.getState().confirmClear).toBe(true)
    expect(c.getState().turns.length).toBeGreaterThan(0) // nothing cleared yet
    c.cancelNewTalk()
    expect(c.getState().confirmClear).toBe(false)
    expect(c.getState().stage).toBe('finished')
    c.confirmNewTalk() // without asking first: does nothing
    expect(c.getState().stage).toBe('finished')
    c.newTalk()
    c.confirmNewTalk()
    const s = c.getState()
    expect(s).toMatchObject({ stage: 'setup', notes: '', turns: [], draft: '', choice: 'manager', confirmClear: false })
    expect(s.feedback.state).toBe('idle')
    expect(s.situation).toBeUndefined()
  })
})

describe('copy', () => {
  it('copies the situation, the talk and the feedback, only when asked', async () => {
    const { c, written } = setup()
    await play(c, 2)
    c.finish()
    await tick()
    expect(written).toEqual([])
    c.copyText()
    await tick()
    expect(written).toHaveLength(1)
    expect(written[0]).toContain('Mr. Varga')
    expect(written[0]).toContain('You: my message 1')
    expect(written[0]).toContain('Partner: Question 1?')
    expect(written[0]).toContain('## Logic')
    expect(c.getState().copy).toBe('done')
  })

  it('says it failed when there is no clipboard, and drops a result after the text changed', async () => {
    const a = setup({ writeText: undefined })
    await play(a.c, 1)
    a.c.copyText()
    expect(a.c.getState().copy).toBe('failed')

    const d = deferred<void>()
    const b = setup({ writeText: () => d.promise })
    await play(b.c, 1)
    b.c.copyText()
    await say(b.c, 'more text') // the talk changed
    d.resolve()
    await tick()
    expect(b.c.getState().copy).toBe('idle')
  })

  it('has no copy text before a talk has started', () => {
    expect(talkCopyText(createPartnerController().getState())).toBe('')
  })
})

describe('the given situations', () => {
  it('the manager and interviewer cases both start without notes', () => {
    for (const s of SITUATIONS) {
      const { c } = setup()
      c.setChoice(s.id)
      c.start()
      expect(c.getState().situation?.role).toBe(s.role)
    }
  })

  it('the controller file has no way to save', async () => {
    const { readFileSync } = await import('node:fs')
    const code = readFileSync(new URL('./partner-state.ts', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')
    expect(code).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|onSave|exportProgress|downloads|\bstore\b|Store|progress/i)
    expect(code).not.toMatch(/from 'react/)
    for (const m of code.matchAll(/^import .* from '(.*)'/gm)) expect(['./partner-situations.ts']).toContain(m[1])
  })
})
