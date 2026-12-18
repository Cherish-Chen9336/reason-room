// What the app shows as saved progress, as a small pure reducer.
// `waiting` holds imported records whose save failed. The store keeps them and saves them
// with the next successful save, so they join `progress` then ("flush").

import { emptyProgress, isEmpty, mergeProgress, type Progress } from '../progress/model.ts'

export interface ProgressState {
  progress: Progress
  waiting: Progress
}

export type ProgressAction =
  | { type: 'load'; progress: Progress }
  | { type: 'show'; records: Progress }
  | { type: 'wait'; records: Progress }
  | { type: 'flush' }

export const startState = (): ProgressState => ({ progress: emptyProgress(), waiting: emptyProgress() })

export function progressReducer(state: ProgressState, action: ProgressAction): ProgressState {
  switch (action.type) {
    case 'load':
      // Merged, never put in place: a late load must not wipe out an answer given while it was slow.
      return { ...state, progress: mergeProgress(state.progress, action.progress) }
    case 'show':
      return { ...state, progress: mergeProgress(state.progress, action.records) }
    case 'wait':
      return { ...state, waiting: mergeProgress(state.waiting, action.records) }
    case 'flush':
      return isEmpty(state.waiting) ? state : { progress: mergeProgress(state.progress, state.waiting), waiting: emptyProgress() }
  }
}
