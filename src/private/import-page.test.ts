// @vitest-environment jsdom
//
// Import on the REAL private page (src/private/main.tsx) in jsdom, a simulated browser:
// export a file, load it back, and check what is saved and what is sent. The file is read in
// the page only. See page-test-kit.ts for the recorders, and DECISIONS.md (2026-12-17) for
// what jsdom cannot show.

import { join } from 'node:path'
import { waitFor, within } from '@testing-library/dom'
import type { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import { mergeProgress, readProgress, recordAnswer, type Progress, type SavedWriting } from '../progress/model.ts'
import { readBackup } from '../progress/report.ts'
import { closePage, everythingSavedOrSent, installClaude, installRecorders, loadPage, newPerson, newWorld, removeRecorders, type World } from './page-test-kit.ts'

const held = vi.hoisted(() => ({ roots: [] as { unmount(): void }[] }))
vi.mock('react-dom/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-dom/client')>()
  return {
    ...real,
    createRoot: (...args: Parameters<typeof real.createRoot>) => {
      const root = real.createRoot(...args)
      held.roots.push(root)
      return root
    },
  }
})

const bundle = loadContent(join(import.meta.dirname, '..', '..', 'content'))
const q1 = bundle.lessons[0].quiz[0]
const q2 = bundle.lessons[0].quiz[1]
const task = bundle.lessons.find((l) => l.id === 'u4-08')!.writing[0]
const MARK = 'impmark-7731'
const DOC = 'data/users/user-1/visit-seed'

const writing = (): SavedWriting => ({ task: task.id, task_version: task.version, text: `${MARK}: my invented answer`, ticked: [0, 1], at: '2026-05-30T10:00:00.000Z', release: 'r0' })
const seeded = (): Progress => ({
  progress_format: 1,
  answers: [
    recordAnswer(q1, q1.options[0].id, 'r0', new Date('2026-05-28T08:00:00.000Z')),
    recordAnswer(q2, q2.options[1].id, 'r0', new Date('2026-05-29T08:00:00.000Z')),
  ],
  writing: [writing()],
})

let w: World
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  w = newWorld()
  installRecorders(w)
})
afterEach(async () => {
  await closePage(held)
  removeRecorders()
  delete window.claude
  document.body.innerHTML = ''
})

const page = () => within(document.body)
const fileInput = () => document.querySelector<HTMLInputElement>('input[type=file]')!
const upload = (user: ReturnType<typeof userEvent.setup>, text: string, name = 'progress.md') => user.upload(fileInput(), new File([text], name, { type: 'text/markdown' }))
/** Everything in storage, merged. */
const storedProgress = () => mergeProgress(...[...w.docs.values()].map((d) => readProgress(d).progress))

/** Opens the page on some saved progress, and exports it. Returns the exported file. */
async function exportedFile(user: ReturnType<typeof userEvent.setup>, p: Progress = seeded()) {
  w.docs.set(DOC, { ...structuredClone(p) })
  installClaude(w, { db: true })
  await loadPage(held)
  await user.click(page().getByRole('button', { name: 'Export my progress' }))
  await waitFor(() => expect(w.downloads).toHaveLength(1))
  return w.downloads[0].data
}

/** Opens the page on empty storage, as on a new device. */
async function reopenEmpty() {
  await closePage(held)
  w.docs.clear()
  w.dbWrites.length = 0
  localStorage.clear()
  installClaude(w, { db: true })
  await loadPage(held)
}

const fileWith = (data: unknown) => `# Reason Room progress\n\n## Backup data\n\n\`\`\`json\n${JSON.stringify(data, null, 1)}\n\`\`\`\n`

describe('Import on the real private page', { timeout: 30_000 }, () => {
  it('round trip: export, then import into an empty store, saves the same records, and nothing before "Add them"', async () => {
    const user = newPerson(w)
    const text = await exportedFile(user)
    const original = readBackup(text)
    await reopenEmpty()
    expect(w.dbWrites).toEqual([])

    await upload(user, text)
    await page().findByText('This file has 2 answers and 1 writing answer that are not here yet.')
    expect(w.dbWrites).toEqual([]) // nothing is saved before "Add them"
    expect(page().getByRole('button', { name: 'Cancel' })).toBeTruthy()

    await user.click(page().getByRole('button', { name: 'Add them' }))
    await page().findByText('Added 2 answers and 1 writing answer.')
    expect(page().getByText('Reload the page to see them in the lessons. Save anything you are writing first.')).toBeTruthy()
    expect(storedProgress()).toEqual(mergeProgress(original))
    // one save
    expect(w.dbWrites).toHaveLength(1)
  })

  it('importing twice: the second time adds nothing and saves nothing', async () => {
    const user = newPerson(w)
    const text = await exportedFile(user)
    await reopenEmpty()
    await upload(user, text)
    await user.click(await page().findByRole('button', { name: 'Add them' }))
    await page().findByText(/^Added /)
    const saves = w.dbWrites.length
    await user.click(page().getByRole('button', { name: 'Close' }))

    await upload(user, text) // the same file again, without reloading
    await page().findByText('Everything in this file is already here.')
    expect(page().queryByRole('button', { name: 'Add them' })).toBeNull()
    expect(w.dbWrites).toHaveLength(saves)

    // Also after a reload: the records are now in storage.
    await closePage(held)
    installClaude(w, { db: true })
    await loadPage(held)
    await upload(user, text)
    await page().findByText('Everything in this file is already here.')
    expect(w.dbWrites).toHaveLength(saves)
    expect(storedProgress().answers).toHaveLength(2)
  })

  it('cancel saves nothing', async () => {
    const user = newPerson(w)
    const text = await exportedFile(user)
    await reopenEmpty()
    await upload(user, text)
    await user.click(await page().findByRole('button', { name: 'Cancel' }))
    expect(page().queryByText(/not here yet/)).toBeNull()
    expect(w.dbWrites).toEqual([])
  })

  it('adds only what is missing and keeps what is already saved', async () => {
    const user = newPerson(w)
    const text = await exportedFile(user)
    await closePage(held)
    const have = seeded()
    have.answers = [have.answers[0]]
    have.writing = []
    w.docs.clear()
    w.docs.set(DOC, { ...have })
    installClaude(w, { db: true })
    await loadPage(held)
    await upload(user, text)
    await page().findByText('This file has 1 answer and 1 writing answer that are not here yet.')
    await user.click(page().getByRole('button', { name: 'Add them' }))
    await page().findByText('Added 1 answer and 1 writing answer.')
    expect(storedProgress()).toEqual(mergeProgress(seeded()))
    expect(w.docs.get(DOC)).toEqual(have) // the old document is not rewritten
  })

  it('accepts Windows line endings', async () => {
    const user = newPerson(w)
    const text = await exportedFile(user)
    await reopenEmpty()
    await upload(user, text.replace(/\n/g, '\r\n'))
    await page().findByText('This file has 2 answers and 1 writing answer that are not here yet.')
  })

  it('gives a plain message for a wrong, damaged or newer file, and saves nothing', async () => {
    const user = newPerson(w)
    installClaude(w, { db: true })
    await loadPage(held)
    const cases: [string, string, RegExp][] = [
      ['notes.md', 'Just my shopping list.', /^This is not a Reason Room progress file\.$/],
      ['bad.md', '## Backup data\n\n```json\n{ "progress_format": 1, \n```\n', /^The saved data in this file is damaged, so nothing was read\.$/],
      ['new.md', fileWith({ progress_format: 2, answers: [], writing: [] }), /newer version of Reason Room/],
      ['big.md', 'x'.repeat(5 * 1024 * 1024 + 1), /^This file is too big\./],
    ]
    for (const [name, text, message] of cases) {
      await upload(user, text, name)
      const alert = await page().findByRole('alert')
      expect(alert.textContent).toMatch(message)
      expect(alert.textContent).not.toMatch(/JSON|Unexpected|SyntaxError/)
    }
    expect(w.dbWrites).toEqual([])
  })

  it('leaves out odd and oversized records, counts them, and adds the rest', async () => {
    const user = newPerson(w)
    installClaude(w, { db: true })
    await loadPage(held)
    const good = seeded()
    const odd = {
      progress_format: 1,
      answers: [good.answers[0], { ...good.answers[1], item: 'x'.repeat(101) }, { ...good.answers[1], at: '2999-01-01T00:00:00.000Z' }],
      writing: [{ ...good.writing[0], text: 'y'.repeat(4001) }, { ...good.writing[0], ticked: Array.from({ length: 51 }, (_, i) => i) }],
    }
    await upload(user, fileWith(odd))
    await page().findByText('This file has 1 answer that is not here yet.')
    expect(page().getByText('4 records could not be read and were left out.')).toBeTruthy()
    await user.click(page().getByRole('button', { name: 'Add them' }))
    await page().findByText('Added 1 answer.')
    expect(page().getByText('4 records could not be read and were left out.')).toBeTruthy()
    expect(storedProgress().answers).toHaveLength(1)
    expect(storedProgress().writing).toHaveLength(0)
  })

  /** Makes saving to claude.ai storage fail while `state.failing` is true, and wait while `state.hold` is set. */
  function breakableStorage() {
    const state = { failing: true, hold: undefined as Promise<void> | undefined }
    const real = window.claude!.use
    window.claude!.use = ((name: string) =>
      real(name as never).then((cap) => {
        if (name !== 'db' || !cap) return cap
        const db = cap as { doc: (p: string) => { set: (d: Record<string, unknown>) => Promise<void> } }
        return {
          ...db,
          doc: (path: string) => ({
            ...db.doc(path),
            set: async (data: Record<string, unknown>) => {
              await state.hold
              if (state.failing) throw new Error('disk is full.')
              return db.doc(path).set(data)
            },
          }),
        }
      })) as never
    return state
  }

  it('does not say "Added" when the save fails, offers a retry, and the same file can be chosen again', async () => {
    const user = newPerson(w)
    const text = await exportedFile(user)
    await reopenEmpty()
    const storage = breakableStorage()
    await closePage(held) // reload on the failing storage
    await loadPage(held)
    await upload(user, text)
    await user.click(await page().findByRole('button', { name: 'Add them' }))
    await page().findByText('Not saved yet: disk is full. Press “Add them” to try again. The page also tries again when it saves your next answer.')
    expect(page().queryByText(/^Added /)).toBeNull()
    expect(w.docs.size).toBe(0)

    // Cancel, then choose the same file again: the records are still offered.
    await user.click(page().getByRole('button', { name: 'Cancel' }))
    await upload(user, text)
    await page().findByText('This file has 2 answers and 1 writing answer that are not here yet.')
    storage.failing = false
    await user.click(page().getByRole('button', { name: 'Add them' }))
    await page().findByText('Added 2 answers and 1 writing answer.')
    const stored = storedProgress()
    expect(stored.answers).toHaveLength(2) // saved once, no duplicates
    expect(stored.writing).toHaveLength(1)
    expect(stored).toEqual(mergeProgress(seeded()))
  })

  it('after a failed import, her next answer saves both, and importing again then adds nothing twice', async () => {
    const user = newPerson(w)
    const text = await exportedFile(user)
    await reopenEmpty()
    const storage = breakableStorage()
    await closePage(held)
    await loadPage(held)
    await upload(user, text)
    await user.click(await page().findByRole('button', { name: 'Add them' }))
    await page().findByText(/^Not saved yet:/)
    await user.click(page().getByRole('button', { name: 'Cancel' }))

    // A normal answer, once storage works again.
    storage.failing = false
    await user.click(within(document.querySelector('nav.toc') as HTMLElement).getAllByRole('button', { name: 'Where did this belief come from?' })[0])
    await user.click(within(document.getElementById('u1-01')!).getByRole('radio', { name: q1.options[0].text }))
    await waitFor(() => expect(storedProgress().answers).toHaveLength(3))
    expect(storedProgress().writing).toHaveLength(1)

    await upload(user, text)
    await page().findByText('Everything in this file is already here.')
    expect(storedProgress().answers).toHaveLength(3)
  })

  /** Opens the page on empty, failing storage, and leaves a failed import preview open. */
  async function failedPreview(user: ReturnType<typeof userEvent.setup>) {
    const text = await exportedFile(user)
    await reopenEmpty()
    const storage = breakableStorage()
    await closePage(held)
    await loadPage(held)
    await upload(user, text)
    await user.click(await page().findByRole('button', { name: 'Add them' }))
    await page().findByText(/^Not saved yet:/)
    return { text, storage }
  }
  const answerInLesson = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(within(document.querySelector('nav.toc') as HTMLElement).getAllByRole('button', { name: 'Where did this belief come from?' })[0])
    await user.click(within(document.getElementById('u1-01')!).getByRole('radio', { name: q1.options[0].text }))
  }

  it('with a failed preview left open, an ordinary answer that saves turns it into "Added", and nothing is added twice', async () => {
    const user = newPerson(w)
    const { storage } = await failedPreview(user)
    storage.failing = false
    await answerInLesson(user)
    await waitFor(() => expect(storedProgress().answers).toHaveLength(3))
    await page().findByText('Added 2 answers and 1 writing answer.')
    expect(page().queryByText(/Not saved yet/)).toBeNull()
    expect(page().queryByRole('button', { name: 'Add them' })).toBeNull()
    expect(page().getByText('Reload the page to see them in the lessons. Save anything you are writing first.')).toBeTruthy()
    expect(storedProgress().writing).toHaveLength(1)
    expect(w.dbWrites.length).toBeGreaterThan(0)
  })

  it('with a failed preview left open, an ordinary answer that also fails keeps "Not saved yet", and the retry still works', async () => {
    const user = newPerson(w)
    const { storage } = await failedPreview(user)
    await answerInLesson(user) // fails too
    await waitFor(() => expect(page().getAllByRole('alert').map((a) => a.textContent).join('|')).toMatch(/Not saved: disk is full/))
    expect(page().getByText(/^Not saved yet:/)).toBeTruthy()
    expect(page().queryByText(/^Added /)).toBeNull()
    storage.failing = false
    await user.click(page().getByRole('button', { name: 'Add them' }))
    await page().findByText('Added 2 answers and 1 writing answer.')
    const stored = storedProgress()
    expect(stored.answers).toHaveLength(3)
    expect(stored.writing).toHaveLength(1)
  })

  it('counts an answer saved while the file is still being read', async () => {
    const user = newPerson(w)
    const { text, storage } = await failedPreview(user)
    await user.click(page().getByRole('button', { name: 'Cancel' }))
    let finish!: () => void
    const slow = new File([text], 'a.md')
    Object.defineProperty(slow, 'text', { value: () => new Promise<string>((done) => (finish = () => done(text))) })
    await user.upload(fileInput(), slow)
    storage.failing = false
    await answerInLesson(user) // saves, and the earlier failed records are saved with it
    await waitFor(() => expect(storedProgress().answers).toHaveLength(3))
    finish()
    await page().findByText('Everything in this file is already here.')
    expect(page().queryByText(/not here yet/)).toBeNull()
  })

  it('shows the last file chosen when two files are read at the same time', async () => {
    const user = newPerson(w)
    const text = await exportedFile(user)
    await reopenEmpty()
    const slow = new File([text], 'a.md')
    Object.defineProperty(slow, 'text', { value: () => new Promise<string>((done) => setTimeout(() => done(text), 150)) })
    const small = fileWith({ progress_format: 1, answers: [seeded().answers[0]], writing: [] })
    await user.upload(fileInput(), slow)
    await upload(user, small, 'b.md')
    await page().findByText('This file has 1 answer that is not here yet.')
    await new Promise<void>((done) => setTimeout(done, 300))
    expect(page().getByText('This file has 1 answer that is not here yet.')).toBeTruthy()
    expect(page().queryByText(/2 answers/)).toBeNull()
  })

  it('does not let a second file be chosen while saving, and the save then ends as one', async () => {
    const user = newPerson(w)
    const text = await exportedFile(user)
    await reopenEmpty()
    const storage = breakableStorage()
    storage.failing = false
    let release!: () => void
    storage.hold = new Promise<void>((done) => (release = done))
    await closePage(held)
    await loadPage(held)
    await upload(user, text)
    await user.click(await page().findByRole('button', { name: 'Add them' }))
    await waitFor(() => expect((page().getByRole('button', { name: 'Import progress' }) as HTMLButtonElement).disabled).toBe(true))
    expect(fileInput().disabled).toBe(true)
    await upload(user, fileWith({ progress_format: 1, answers: [seeded().answers[0]], writing: [] }), 'b.md')
    expect(page().queryByText(/1 answer that is/)).toBeNull() // still the first file
    release()
    await page().findByText('Added 2 answers and 1 writing answer.')
    expect((page().getByRole('button', { name: 'Import progress' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('never sends anything from the file to the AI or anywhere else, and shows only counts', async () => {
    const user = newPerson(w)
    const text = await exportedFile(user)
    expect(text).toContain(MARK)
    await reopenEmpty()
    await upload(user, text)
    await user.click(await page().findByRole('button', { name: 'Add them' }))
    await page().findByText(/^Added /)
    expect(document.body.textContent).not.toContain(MARK)
    expect(w.samples).toEqual([])
    expect(w.network).toEqual([])
    expect(w.clipboard).toEqual([])
    expect(w.cookies).toEqual([])
    expect(w.urlChanges).toEqual([])
    expect(w.session).toEqual([])
    await closePage(held)
    const places = everythingSavedOrSent(w)
    // The text is saved only in claude.ai storage, where answers belong.
    for (const [name, place] of Object.entries(places)) {
      if (name === 'dbWrites' || name === 'storedDocs' || name === 'downloads') continue // saved answers, and the export made before
      expect(JSON.stringify(place), name).not.toContain(MARK)
    }
  })

  it('has an Import button only on the private page, next to Export', async () => {
    installClaude(w, { db: true })
    await loadPage(held)
    const header = within(document.querySelector('header')!)
    expect(header.getByRole('button', { name: 'Import progress' })).toBeTruthy()
    expect(header.getByRole('button', { name: 'Export my progress' })).toBeTruthy()
  })
})
