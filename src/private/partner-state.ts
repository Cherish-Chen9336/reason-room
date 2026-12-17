// The state of the practice partner (private page only).
//
// Privacy rule: everything typed here and everything the partner says lives only in
// this open page. There is no save function, no store, and no export in this file, and
// it is never given one. Text goes to Claude only when she presses Send, Finish, or
// Try again, and to the clipboard only when she presses Copy.
//
// The talk has clear stages: setup, talking, deciding, decided, finished.
//   setup     she picks a situation.
//   talking   the partner asks questions. Her next message gets a question back.
//   deciding  three questions have been asked. Her next message gets the decision.
//   decided   the decision is shown. Only "Finish" is left.
//   finished  the talk is closed. Feedback is asked for, once at a time.
// The app decides which turn is the last, not the AI: three questions, then the decision.

import { PARTNER_CHECKLIST, ROLE_LABEL, SITUATIONS, situationText, type Role } from './partner-situations.ts'

export const PARTNER_NOTES_MAX = 2000
export const PARTNER_TURN_MAX = 1500
export const PARTNER_QUESTIONS = 3

export type Stage = 'setup' | 'talking' | 'deciding' | 'decided' | 'finished'
export type Choice = 'manager' | 'interviewer' | 'own'

export interface Turn {
  speaker: 'you' | 'partner'
  kind: 'opening' | 'reply' | 'question' | 'decision'
  text: string
}

/** What the AI gets for one partner turn. Her words and the situation are data, never instructions. */
export interface PartnerRequest {
  role: Role
  situation: string
  turnKind: 'question' | 'decision'
  turns: { speaker: 'learner' | 'partner'; text: string }[]
}

export interface FeedbackRequest {
  role: Role
  situation: string
  checklist: string[]
  turns: { speaker: 'learner' | 'partner'; text: string }[]
}

export type AskPartner = (req: PartnerRequest) => Promise<string>
export type AskFeedback = (req: FeedbackRequest) => Promise<string>

export interface PartnerDeps {
  askPartner?: AskPartner
  askFeedback?: AskFeedback
  /** Writes text to the clipboard. May be missing, may throw, may reject. */
  writeText?: (text: string) => Promise<void>
}

export interface PartnerSnapshot {
  stage: Stage
  choice: Choice
  ownRole: Role
  notes: string
  /** Fixed when the talk starts. */
  situation?: { role: Role; text: string }
  /** Only finished exchanges. A failed call adds nothing here. */
  turns: Turn[]
  draft: string
  request: { state: 'idle' | 'waiting' | 'error'; error?: string }
  feedback: { state: 'idle' | 'waiting' | 'done' | 'error'; text?: string; error?: string }
  copy: 'idle' | 'done' | 'failed'
  confirmClear: boolean
}

const initial = (): PartnerSnapshot => ({
  stage: 'setup',
  choice: 'manager',
  ownRole: 'manager',
  notes: '',
  turns: [],
  draft: '',
  request: { state: 'idle' },
  feedback: { state: 'idle' },
  copy: 'idle',
  confirmClear: false,
})

export const questionsAsked = (turns: Turn[]) => turns.filter((t) => t.kind === 'question').length
export const youTurns = (turns: Turn[]) => turns.filter((t) => t.speaker === 'you').length
const forAi = (turns: Turn[]) => turns.map((t) => ({ speaker: t.speaker === 'you' ? ('learner' as const) : ('partner' as const), text: t.text }))

/**
 * Finish is open once she has answered at least one question, and the partner has replied to that.
 * It is closed while the box holds text (an unsent draft, or an answer whose call failed), so Finish never loses text.
 */
export const canFinish = (s: PartnerSnapshot) =>
  (s.stage === 'talking' || s.stage === 'deciding' || s.stage === 'decided') && s.request.state !== 'waiting' && s.draft === '' && youTurns(s.turns) >= 2

export const canStart = (s: PartnerSnapshot) => s.stage === 'setup' && (s.choice !== 'own' || s.notes.trim() !== '')

/** The text copied by the Copy button: the situation, the talk, and the feedback if there is some. */
export function talkCopyText(s: PartnerSnapshot): string {
  const parts: string[] = []
  if (s.situation) parts.push(`Practice talk with ${ROLE_LABEL[s.situation.role]} (played by Claude)\n\n${s.situation.text}`)
  if (s.turns.length > 0) parts.push(s.turns.map((t) => `${t.speaker === 'you' ? 'You' : 'Partner'}: ${t.text}`).join('\n\n'))
  if (s.feedback.state === 'done' && s.feedback.text) parts.push(`Feedback (from an AI, it can be wrong)\n\n${s.feedback.text}`)
  return parts.join('\n\n')
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** All the partner logic, with no React. State lives only in this object. */
export function createPartnerController(initialDeps: () => PartnerDeps = () => ({})) {
  let latest: PartnerDeps | undefined
  const getDeps = () => latest ?? initialDeps()
  let state: PartnerSnapshot = initial()
  const listeners = new Set<() => void>()
  // Counts requests, new talks, finishes and unmounts. A reply is used only if none of them happened since.
  let generation = 0
  // Counts Copy presses and changes. A clipboard result counts only if it is from the latest press and the text is unchanged.
  let copyToken = 0
  const set = (patch: Partial<PartnerSnapshot>) => {
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  }
  const hasText = () => state.turns.length > 0 || state.draft !== '' || state.notes !== '' || state.feedback.state !== 'idle'

  const ctl = {
    setDeps(d: PartnerDeps) {
      latest = d
    },
    getState: () => state,
    subscribe: (l: () => void) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    unmount() {
      generation++
    },

    // --- setup ---
    setChoice(c: Choice) {
      if (state.stage === 'setup') set({ choice: c })
    },
    setOwnRole(r: Role) {
      if (state.stage === 'setup') set({ ownRole: r })
    },
    // The limits are enforced here, not only by the HTML box.
    setNotes(t: string) {
      if (state.stage !== 'setup') return
      set({ notes: t.slice(0, PARTNER_NOTES_MAX) })
    },
    start() {
      if (!canStart(state)) return
      const given = SITUATIONS.find((s) => s.id === state.choice)
      const situation = given
        ? { role: given.role, text: situationText(given) }
        : { role: state.ownRole, text: state.notes.slice(0, PARTNER_NOTES_MAX) }
      copyToken++
      set({ stage: 'talking', situation, turns: [], draft: '', request: { state: 'idle' }, copy: 'idle' })
    },

    // --- the talk ---
    setDraft(t: string) {
      // The box is locked while a reply is awaited, so what is sent is what is added to the talk.
      if (state.stage !== 'talking' && state.stage !== 'deciding') return
      if (state.request.state === 'waiting') return
      set({ draft: t.slice(0, PARTNER_TURN_MAX) })
    },
    /** Send, and also Try again after a failure: the same call, with no second copy of her turn. */
    send() {
      if (state.stage !== 'talking' && state.stage !== 'deciding') return
      if (state.request.state === 'waiting') return // double send
      const text = state.draft.slice(0, PARTNER_TURN_MAX)
      if (text.trim() === '') return
      const { askPartner } = getDeps()
      const situation = state.situation!
      if (!askPartner) {
        set({ request: { state: 'error', error: 'The partner is not available.' } })
        return
      }
      const turnKind = state.stage === 'deciding' ? 'decision' : 'question'
      const sentOpening = state.turns.length === 0
      const token = ++generation
      set({ request: { state: 'waiting' } })
      const req: PartnerRequest = {
        role: situation.role,
        situation: situation.text,
        turnKind,
        turns: [...forAi(state.turns), { speaker: 'learner', text }],
      }
      const resolve = (result: { text: string } | { error: string }) => {
        if (generation !== token) return // a new talk, a finish or a closed page came first
        if ('error' in result) {
          set({ request: { state: 'error', error: result.error } })
          return
        }
        const reply = result.text
        if (reply.trim() === '') {
          set({ request: { state: 'error', error: 'The AI reply was empty. Please try again.' } })
          return
        }
        const turns: Turn[] = [
          ...state.turns,
          { speaker: 'you', kind: sentOpening ? 'opening' : 'reply', text },
          { speaker: 'partner', kind: turnKind, text: reply },
        ]
        const stage: Stage = turnKind === 'decision' ? 'decided' : questionsAsked(turns) >= PARTNER_QUESTIONS ? 'deciding' : 'talking'
        copyToken++
        set({ turns, stage, draft: '', request: { state: 'idle' }, copy: 'idle' })
      }
      let p: Promise<string>
      try {
        p = askPartner(req)
      } catch (e) {
        resolve({ error: messageOf(e) })
        return
      }
      p.then(
        (t) => resolve({ text: t }),
        (e: unknown) => resolve({ error: messageOf(e) }),
      )
    },

    // --- the end ---
    /** Closes the talk and asks for feedback on what she has sent so far. */
    finish() {
      if (!canFinish(state)) return
      generation++ // anything still on its way is dropped
      copyToken++
      set({ stage: 'finished', request: { state: 'idle' }, feedback: { state: 'idle' }, copy: 'idle' })
      ctl.requestFeedback()
    },
    /** Asks for the feedback. Also used by Try again. One request at a time. */
    requestFeedback() {
      if (state.stage !== 'finished') return
      if (state.feedback.state === 'waiting' || state.feedback.state === 'done') return
      const { askFeedback } = getDeps()
      const situation = state.situation!
      if (!askFeedback) {
        set({ feedback: { state: 'error', error: 'Feedback is not available.' } })
        return
      }
      const token = ++generation
      set({ feedback: { state: 'waiting' } })
      const resolve = (result: { text: string } | { error: string }) => {
        if (generation !== token) return
        copyToken++
        if ('error' in result) set({ feedback: { state: 'error', error: result.error }, copy: 'idle' })
        else if (result.text.trim() === '') set({ feedback: { state: 'error', error: 'The AI reply was empty. Please try again.' }, copy: 'idle' })
        else set({ feedback: { state: 'done', text: result.text }, copy: 'idle' })
      }
      let p: Promise<string>
      try {
        p = askFeedback({ role: situation.role, situation: situation.text, checklist: PARTNER_CHECKLIST, turns: forAi(state.turns) })
      } catch (e) {
        resolve({ error: messageOf(e) })
        return
      }
      p.then(
        (t) => resolve({ text: t }),
        (e: unknown) => resolve({ error: messageOf(e) }),
      )
    },

    // --- copy, and a new talk ---
    copyText() {
      const text = talkCopyText(state)
      if (text === '') return
      const token = ++copyToken
      const apply = (copy: 'done' | 'failed') => {
        if (copyToken === token && talkCopyText(state) === text) set({ copy })
      }
      let write: Promise<void> | undefined
      try {
        write = getDeps().writeText?.(text)
      } catch {
        write = undefined
      }
      if (!write) return apply('failed')
      write.then(
        () => apply('done'),
        () => apply('failed'),
      )
    },
    /** If there is text, asks first. If not, starts again at once. */
    newTalk() {
      if (state.stage === 'setup') return
      if (hasText()) set({ confirmClear: true })
      else ctl.clearAll()
    },
    cancelNewTalk() {
      set({ confirmClear: false })
    },
    /** Only after "Clear this talk and start again?" was pressed. */
    confirmNewTalk() {
      if (state.confirmClear) ctl.clearAll()
    },
    clearAll() {
      generation++ // a late reply from the old talk is dropped
      copyToken++
      // Replace the whole state, so no old field (the situation, for one) can survive.
      state = initial()
      listeners.forEach((l) => l())
    },
  }
  return ctl
}

export type PartnerController = ReturnType<typeof createPartnerController>
