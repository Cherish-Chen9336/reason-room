// Where progress is kept. The public site uses the browser; the private page
// uses its private claude.ai storage (src/private/claude-store.ts).
//
// Stores only ever ADD records. Nothing saved is rewritten or removed, so two
// open tabs, or an older and a newer version of the page, can't erase each
// other's answers.

import { emptyProgress, isEmpty, mergeProgress, readProgress, type Progress, type ReadResult, type SavedAnswer, type SavedWriting } from './model.ts'

export interface NewRecords {
  answers?: SavedAnswer[]
  writing?: SavedWriting[]
}

export interface ProgressStore {
  /** Human-readable place, shown to the learner. */
  readonly where: string
  /** Shown as a warning when saving is not where the learner would expect. */
  readonly warning?: string
  load(): Promise<ReadResult>
  /** Resolves once the records are stored; rejects with a readable message. */
  add(records: NewRecords): Promise<void>
}

export const toProgress = (r: NewRecords): Progress => ({ ...emptyProgress(), answers: r.answers ?? [], writing: r.writing ?? [] })

const KEY = 'reason-room:progress'

/**
 * Browser storage. Storage can be blocked (private windows, strict settings) or
 * full; then the app still works, and `add` rejects so the UI can say so.
 */
export function browserStore(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeLocalStorage(), opts: { where?: string; warning?: string } = {}): ProgressStore {
  /** Reads what is stored. Anything it can't fully read is copied aside first, so a later write can't destroy it. */
  const read = (): ReadResult => {
    damagedNotKept = false
    let text: string | null
    try {
      text = storage?.getItem(KEY) ?? null
    } catch {
      return { progress: emptyProgress(), rejected: 0 }
    }
    if (!text) return { progress: emptyProgress(), rejected: 0 }
    let result: ReadResult
    try {
      result = readProgress(JSON.parse(text))
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e // a newer format: refuse, never overwrite
      result = { progress: emptyProgress(), rejected: 1 }
    }
    if (result.rejected > 0) keepAside(text)
    return result
  }

  /** Copies damaged text aside. If that fails, nothing may be written over it. */
  const keepAside = (text: string) => {
    const aside = `${KEY}:damaged`
    try {
      const existing = storage!.getItem(aside)
      if (existing === text) return
      storage!.setItem(existing === null ? aside : `${aside}:${Date.now()}`, text)
    } catch {
      damagedNotKept = true
    }
  }
  let damagedNotKept = false
  /** Records whose save failed. Every later save includes them, so none are lost. */
  let unsaved = emptyProgress()

  return {
    where: opts.where ?? 'this browser',
    warning: opts.warning,
    async load() {
      return read()
    },
    async add(records) {
      unsaved = mergeProgress(unsaved, toProgress(records))
      if (!storage) throw new Error('This browser is not saving data (storage is blocked).')
      // Read again just before writing, so another tab's new answers are kept.
      // (Reading and writing happen in one step, with no waiting in between.)
      const stored = read().progress
      if (damagedNotKept) throw new Error('Saved data is damaged and could not be backed up, so nothing was saved over it.')
      if (isEmpty(unsaved)) return
      try {
        storage.setItem(KEY, JSON.stringify(mergeProgress(stored, unsaved)))
      } catch {
        throw new Error('This browser refused to save (storage may be full or blocked).')
      }
      unsaved = emptyProgress()
    },
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
