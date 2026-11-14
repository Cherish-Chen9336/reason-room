// The small part of the claude.ai page runtime that the private page uses
// (runtime contract 0.2.96). Every capability may be missing: `use()` then
// resolves null, and the page must still work.

export interface DocSnap {
  exists: boolean
  data(): Record<string, unknown> | undefined
}
export interface DocRef {
  get(): Promise<DocSnap>
  set(data: Record<string, unknown>): Promise<void>
}
export interface QuerySnap {
  docs: (DocSnap & { id: string })[]
}
export interface Db {
  doc(path: string): DocRef
  collection(path: string): { get(): Promise<QuerySnap> }
}
export interface User {
  id(): Promise<string | null>
  isOwner(): Promise<boolean>
}
export type Sample = (input: string, opts?: { modelTier?: 'quick' | 'default' | 'complex'; cache?: boolean }) => Promise<{ text: string; truncated?: boolean }>
export interface Downloads {
  save(req: { filename: string; data: string }): Promise<{ status: 'saved' | 'delivered' }>
}

interface Caps {
  db: Db
  user: User
  sample: Sample
  downloads: Downloads
}

declare global {
  interface Window {
    claude?: { use<K extends keyof Caps>(name: K): Promise<Caps[K] | null> }
  }
}

export async function capability<K extends keyof Caps>(name: K): Promise<Caps[K] | null> {
  try {
    return (await window.claude?.use(name)) ?? null
  } catch {
    return null
  }
}

/** A claude.ai error, as text the owner can understand. */
export function describeError(e: unknown): string {
  const err = e as { code?: string; message?: string }
  switch (err?.code) {
    case 'not_granted':
      return 'Permission was not given.'
    case 'rate_limited':
    case 'resource_exhausted':
      return 'Too many requests right now. Wait a minute and try again.'
    case 'quota_exceeded':
      return 'Storage is full.'
    case 'declined':
      return 'Cancelled.'
    default:
      return err?.message ?? 'Something went wrong.'
  }
}
