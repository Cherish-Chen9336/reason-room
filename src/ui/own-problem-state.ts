// The state and helpers for "My own problem" (private page only).
//
// Privacy rule: everything the learner types here lives only in this open page.
// There is no save function, no store, and no export in this file, and it is never
// given one. The text is sent to Claude only when she presses "Get AI feedback".

import { useEffect, useState, useSyncExternalStore } from 'react'
import type { WritingTask } from '../content/types.ts'

export const OWN_CONTEXT_MAX = 2000
export const OWN_ANSWER_MAX = 4000

/** The name of the first box, unless the task gives its own (`own_problem.context_label`). */
export const DEFAULT_CONTEXT_LABEL = 'Your reader, their question, and your facts'

export const OWN_NOTE =
  'Not saved. Copy your text if you want to keep it. “Get AI feedback” sends both boxes to Claude.'

/** Asks the AI about her own problem. Gets the checklist and her two texts, and nothing else. */
export type AskOwn = (checklist: string[], context: string, answer: string) => Promise<string>

/** The switch shows only when the task allows an own problem and the page can ask the AI about it. */
export function showOwnSwitch(task: Pick<WritingTask, 'own_problem'>, aiFeedbackOwn?: AskOwn): boolean {
  return task.own_problem !== undefined && aiFeedbackOwn !== undefined
}

/** The text copied by the Copy button. */
export function ownCopyText(context: string, answer: string, label: string = DEFAULT_CONTEXT_LABEL): string {
  return `${label}:\n${context}\n\nMy answer:\n${answer}`
}

export type Feedback = { state: 'idle' | 'waiting' | 'done' | 'error'; text?: string; key?: string }
export type Mode = 'given' | 'own'

export interface OwnSnapshot {
  mode: Mode
  context: string
  answer: string
  ticked: number[]
  hintsShown: number
  feedback: Feedback
  copy: 'idle' | 'done' | 'failed'
}

/** What the controller needs from outside. Read fresh each time, so a changed task or page is seen. */
export interface OwnDeps {
  checklist?: string[]
  /** The name of the first box (`own_problem.context_label`); the copy heading uses it. */
  contextLabel?: string
  ask?: AskOwn
  /** Writes text to the clipboard. May be missing, may throw, may reject. */
  writeText?: (text: string) => Promise<void>
}

/** Identity of what the feedback was asked for: if either box changes, the feedback is old. */
export const askedKey = (context: string, answer: string) => JSON.stringify([context, answer])

/**
 * All the own-problem logic, with no React. State lives only in this object.
 */
export function createOwnController(initialDeps: () => OwnDeps) {
  let latest: OwnDeps | undefined
  const getDeps = () => latest ?? initialDeps()
  let state: OwnSnapshot = { mode: 'given', context: '', answer: '', ticked: [], hintsShown: 0, feedback: { state: 'idle' }, copy: 'idle' }
  const listeners = new Set<() => void>()
  // Counts requests, mode switches and unmounts. A reply is used only if none of them happened since.
  let generation = 0
  // Counts Copy presses and edits. A clipboard result counts only if it is from the latest press and the text is unchanged.
  let copyToken = 0
  const set = (patch: Partial<OwnSnapshot>) => {
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  }
  const currentCopyText = () => ownCopyText(state.context, state.answer, getDeps().contextLabel)

  const ctl = {
    /** The page gives the controller its newest ask function, checklist and clipboard after each render. */
    setDeps(d: OwnDeps) {
      latest = d
    },
    getState: () => state,
    subscribe: (l: () => void) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    setMode(m: Mode) {
      generation++
      set({ mode: m, feedback: state.feedback.state === 'waiting' ? { state: 'idle' } : state.feedback })
    },
    // The limits are enforced here, not only by the HTML box. Editing clears "Copied".
    setContext(t: string) {
      copyToken++
      set({ context: t.slice(0, OWN_CONTEXT_MAX), copy: 'idle' })
    },
    setAnswer(t: string) {
      copyToken++
      set({ answer: t.slice(0, OWN_ANSWER_MAX), copy: 'idle' })
    },
    setTicked: (ticked: number[]) => set({ ticked }),
    setHintsShown: (hintsShown: number) => set({ hintsShown }),
    unmount() {
      generation++
    },
    /** Starts a request. Returns a token and the exact (truncated) texts to send, or nothing if it cannot ask. */
    requestFeedback() {
      const { ask, checklist } = getDeps()
      if (!ask || !checklist) return undefined
      const context = state.context.slice(0, OWN_CONTEXT_MAX)
      const answer = state.answer.slice(0, OWN_ANSWER_MAX)
      const token = ++generation
      set({ feedback: { state: 'waiting', key: askedKey(context, answer) } })
      return { token, checklist, context, answer }
    },
    /** Uses a reply only if no newer request, mode switch or unmount happened since its token. */
    resolveFeedback(token: number, result: { text: string } | { error: string }) {
      if (generation !== token) return
      if ('text' in result) set({ feedback: { state: 'done', text: result.text, key: state.feedback.key } })
      else set({ feedback: { state: 'error', text: result.error } })
    },
    getFeedback() {
      const req = ctl.requestFeedback()
      if (!req) return
      const { ask } = getDeps()
      let p: Promise<string>
      try {
        p = ask!(req.checklist, req.context, req.answer)
      } catch (e) {
        ctl.resolveFeedback(req.token, { error: e instanceof Error ? e.message : String(e) })
        return
      }
      p.then(
        (text) => ctl.resolveFeedback(req.token, { text }),
        (e: Error) => ctl.resolveFeedback(req.token, { error: e.message }),
      )
    },
    copyText() {
      const text = currentCopyText()
      const token = ++copyToken
      const apply = (copy: 'done' | 'failed') => {
        if (copyToken === token && currentCopyText() === text) set({ copy })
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
  }
  return ctl
}

export type OwnController = ReturnType<typeof createOwnController>

const browserWriteText = (text: string): Promise<void> => navigator.clipboard.writeText(text)

export function useOwnProblem(task: Pick<WritingTask, 'own_problem'>, ask?: AskOwn) {
  const available = showOwnSwitch(task, ask)
  // The holder is updated after each render, before any click can happen.
  const [c] = useState(() => createOwnController(() => ({})))
  const writeText = typeof navigator !== 'undefined' && navigator.clipboard ? browserWriteText : undefined
  const checklist = task.own_problem?.checklist
  const contextLabel = task.own_problem?.context_label
  useEffect(() => {
    c.setDeps({ ask, checklist, contextLabel, writeText })
  })
  useEffect(() => () => c.unmount(), [c])
  const s = useSyncExternalStore(c.subscribe, c.getState, c.getState)
  return {
    available,
    active: available && s.mode === 'own',
    mode: s.mode,
    setMode: c.setMode,
    context: s.context,
    setContext: c.setContext,
    answer: s.answer,
    setAnswer: c.setAnswer,
    ticked: s.ticked,
    setTicked: c.setTicked,
    hintsShown: s.hintsShown,
    setHintsShown: c.setHintsShown,
    feedback: s.feedback,
    getFeedback: c.getFeedback,
    copy: s.copy,
    copyText: c.copyText,
  }
}

export type OwnState = ReturnType<typeof useOwnProblem>
