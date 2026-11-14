// Progress kept in the private page's claude.ai storage, under the viewer's
// own subtree `data/users/<id>/`, which nobody else can read: not other
// viewers, not even the page's owner if it is ever shared.
// It survives reloads and republishing.

import { parseProgress } from '../progress/model.ts'
import type { ProgressStore } from '../progress/store.ts'
import { describeError, type Db } from './claude.ts'

export function claudeStore(db: Db, userId: string): ProgressStore {
  const ref = db.doc(`data/users/${userId}/progress`)
  let writing: Promise<void> = Promise.resolve()
  return {
    where: 'your private claude.ai storage',
    async load() {
      const snap = await ref.get().catch((e) => {
        throw new Error(describeError(e))
      })
      return snap.exists ? parseProgress(snap.data()) : parseProgress(null)
    },
    save(p) {
      // One write at a time to the same document.
      const next = writing.then(() => ref.set({ ...p }))
      writing = next.catch(() => {})
      return next.catch((e) => {
        throw new Error(describeError(e))
      })
    },
  }
}
