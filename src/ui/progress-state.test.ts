import { describe, expect, it } from 'vitest'
import { emptyProgress, mergeProgress, type Progress, type SavedAnswer } from '../progress/model.ts'
import { progressReducer, startState } from './progress-state.ts'

const answer = (item: string, minute: number, chose = `${item}-a`): SavedAnswer => ({
  item,
  item_version: 1,
  chose,
  correct: true,
  at: new Date(Date.UTC(2026, 11, 1, 9, minute)).toISOString(),
  release: 'r1',
})
const progress = (...answers: SavedAnswer[]): Progress => ({ ...emptyProgress(), answers })

describe('loading progress', () => {
  it('holds everything that is in storage', () => {
    const stored = progress(answer('a', 1), answer('b', 2))
    const state = progressReducer(startState(), { type: 'load', progress: stored })
    expect(state.progress.answers.map((a) => a.item)).toEqual(['a', 'b'])
  })

  it('does not let a second, late load replace newer progress', () => {
    const early = progress(answer('a', 1))
    let state = progressReducer(startState(), { type: 'load', progress: early })
    // The learner answers "b" while a second load of the same storage is still running.
    state = progressReducer(state, { type: 'show', records: progress(answer('b', 5)) })
    // The late load finishes. It was read before "b" was saved, so it does not hold it.
    state = progressReducer(state, { type: 'load', progress: early })
    expect(state.progress.answers.map((a) => a.item)).toEqual(['a', 'b'])
  })

  it('still adds records that only the late load has, and leaves no duplicates', () => {
    let state = progressReducer(startState(), { type: 'load', progress: progress(answer('a', 1)) })
    state = progressReducer(state, { type: 'show', records: progress(answer('b', 5)) })
    // Another tab saved "c" in the meantime. A later load sees "a" and "c" (and "b" once it is saved).
    state = progressReducer(state, { type: 'load', progress: progress(answer('a', 1), answer('c', 3), answer('b', 5)) })
    expect(state.progress.answers.map((a) => a.item)).toEqual(['a', 'c', 'b'])
    expect(state.progress).toEqual(mergeProgress(progress(answer('a', 1), answer('b', 5)), progress(answer('c', 3))))
  })

  it('does not touch the records that are waiting to be saved', () => {
    let state = progressReducer(startState(), { type: 'wait', records: progress(answer('w', 4)) })
    state = progressReducer(state, { type: 'load', progress: progress(answer('a', 1)) })
    expect(state.waiting.answers.map((a) => a.item)).toEqual(['w'])
    state = progressReducer(state, { type: 'flush' })
    expect(state.progress.answers.map((a) => a.item)).toEqual(['a', 'w'])
  })
})
