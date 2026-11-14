// Where progress is kept. The public site uses the browser; the private page
// uses its private claude.ai storage (src/private/claude-store.ts).

import { emptyProgress, parseProgress, type Progress } from './model.ts'

export interface ProgressStore {
  /** Human-readable place, shown to the learner. */
  readonly where: string
  load(): Promise<Progress>
  save(p: Progress): Promise<void>
}

const KEY = 'reason-room:progress'

/**
 * Browser storage. Storage can be blocked (private windows, strict settings) or
 * full; then the app still works, and `save` rejects so the UI can say so.
 */
export function browserStore(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeLocalStorage()): ProgressStore {
  return {
    where: 'this browser',
    async load() {
      if (!storage) return emptyProgress()
      let text: string | null
      try {
        text = storage.getItem(KEY)
      } catch {
        return emptyProgress()
      }
      if (!text) return emptyProgress()
      try {
        return parseProgress(JSON.parse(text))
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e
        // Keep the damaged text, so the next save can't destroy it for good.
        try {
          storage.setItem(`${KEY}:damaged`, text)
        } catch {
          /* storage full: nothing more we can do */
        }
        return emptyProgress()
      }
    },
    async save(p) {
      if (!storage) throw new Error('This browser is not saving data (storage is blocked).')
      storage.setItem(KEY, JSON.stringify(p))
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
