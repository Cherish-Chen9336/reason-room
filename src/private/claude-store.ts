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

import { emptyProgress, isEmpty, mergeProgress, readProgress, subtractProgress, type Progress, type ReadResult } from '../progress/model.ts'
import { toProgress, type ProgressStore } from '../progress/store.ts'
import { describeError, type Db } from './claude.ts'

const DOC_LIMIT_BYTES = 200_000

const newVisitId = () => `visit-${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 8)}`
const bytes = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)).length

export function claudeStore(db: Db, userId: string): ProgressStore {
  const collection = `data/users/${userId}`
  let docId = newVisitId()
  /** What storage has confirmed for the current visit document. */
  let confirmed = emptyProgress()
  /** Records not yet confirmed. Every write includes all of them, so a failed write is retried by the next. */
  let pending = emptyProgress()
  let queue: Promise<void> = Promise.resolve()

  /** The pending records that still fit in the current document (by size), oldest first. */
  const nextChunk = (): Progress => {
    let room = DOC_LIMIT_BYTES - bytes(confirmed)
    const chunk = emptyProgress()
    const records = [...pending.answers.map((r) => ['a', r] as const), ...pending.writing.map((r) => ['w', r] as const)]
    for (const [kind, r] of records) {
      const size = bytes(r) + 1
      if (size > room) break
      room -= size
      if (kind === 'a') chunk.answers.push(r)
      else chunk.writing.push(r)
    }
    return chunk
  }

  /** Writes all pending records, starting new documents as each one fills up. */
  const write = async () => {
    while (!isEmpty(pending)) {
      let chunk = nextChunk()
      if (isEmpty(chunk)) {
        // The current document is full: continue in a new one.
        docId = newVisitId()
        confirmed = emptyProgress()
        chunk = nextChunk()
        if (isEmpty(chunk)) throw new Error('A saved record is too large to store.') // can't happen: answers are capped
      }
      const body = mergeProgress(confirmed, chunk)
      await db.doc(`${collection}/${docId}`).set({ ...body })
      confirmed = body
      pending = subtractProgress(pending, chunk) // keeps anything added while this write was running
    }
  }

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
      pending = mergeProgress(pending, toProgress(records))
      // One write at a time to the same document.
      const done = queue.then(write)
      queue = done.catch(() => {})
      return done.catch((e) => {
        throw new Error(describeError(e))
      })
    },
  }
}

/**
 * Answers saved in this browser while claude.ai storage was not connected are
 * copied into private storage the next time it connects, so they don't vanish.
 */
export function withBrowserCatchUp(main: ProgressStore, browser: ProgressStore, isOwner: () => Promise<boolean>): ProgressStore {
  return {
    ...main,
    async load() {
      const ours = await main.load()
      // Only the page's owner: browser storage is shared by everyone using this
      // browser, so another account's fallback answers must not be copied in.
      if (!(await isOwner().catch(() => false))) return ours
      const local = await browser.load().catch(() => ({ progress: emptyProgress(), rejected: 0 }))
      const missing = subtractProgress(local.progress, ours.progress)
      if (isEmpty(missing)) return ours
      const problem = await main.add(missing).then(
        () => undefined,
        // The records stay pending and go with the next save.
        (e: Error) => `Answers saved in this browser earlier could not be copied to private storage yet: ${e.message}`,
      )
      return { progress: mergeProgress(ours.progress, missing), rejected: ours.rejected, problem }
    },
  }
}
