// Progress kept in the private page's claude.ai storage, under the viewer's
// own collection `data/users/<id>`, which nobody else can read: not other
// viewers, not even the page's owner if it is ever shared.
//
// claude.ai storage has no transactions, so a read-then-write could erase
// answers saved by another open tab. Instead, each visit writes only its OWN
// document (`visit-…`), and loading merges every document. The first test
// version wrote one shared document, `progress`; it is still read, never
// written again. A visit starts a fresh document before reaching ~200 KB, well
// under the 256 KB limit per document.

import { mergeProgress, readProgress, type ReadResult } from '../progress/model.ts'
import { toProgress, type ProgressStore } from '../progress/store.ts'
import { describeError, type Db } from './claude.ts'

const DOC_LIMIT_BYTES = 200_000

const newVisitId = () => `visit-${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 8)}`

export function claudeStore(db: Db, userId: string): ProgressStore {
  const collection = `data/users/${userId}`
  let docId = newVisitId()
  let mine = toProgress({})
  let writing: Promise<void> = Promise.resolve()

  return {
    where: 'your private claude.ai storage',
    async load(): Promise<ReadResult> {
      const snap = await db.collection(collection).get().catch((e) => {
        throw new Error(describeError(e))
      })
      let rejected = 0
      const parts = snap.docs.filter((d) => d.exists).map((d) => {
        const r = readProgress(d.data()) // throws for a newer format: then nothing is saved over it
        rejected += r.rejected
        return r.progress
      })
      // Unreadable records stay untouched in their documents: this visit only writes its own.
      return { progress: mergeProgress(...parts), rejected }
    },
    add(records) {
      let next = mergeProgress(mine, toProgress(records))
      if (new TextEncoder().encode(JSON.stringify(next)).length > DOC_LIMIT_BYTES) {
        docId = newVisitId()
        next = toProgress(records)
      }
      mine = next
      const ref = db.doc(`${collection}/${docId}`)
      const body = { ...next }
      // One write at a time to the same document, each with everything this visit saved.
      const done = writing.then(() => ref.set(body))
      writing = done.catch(() => {})
      return done.catch((e) => {
        throw new Error(describeError(e))
      })
    },
  }
}
