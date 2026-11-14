import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import { answerStatus, indexItems, latestCurrent, parseProgress, PROGRESS_FORMAT, recordAnswer, type Progress } from './model.ts'
import { progressReport, readBackup } from './report.ts'
import { browserStore } from './store.ts'

const bundle = loadContent(join(import.meta.dirname, '..', '..', 'content'))
const q1 = bundle.lessons[0].quiz[0]

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v
    },
  }
}

describe('recording answers', () => {
  it('takes correctness from the content, by option ID', () => {
    const right = q1.options.find((o) => o.correct)!
    const wrong = q1.options.find((o) => !o.correct)!
    expect(recordAnswer(q1, right.id, 'r1').correct).toBe(true)
    expect(recordAnswer(q1, wrong.id, 'r1').correct).toBe(false)
  })

  it('refuses an option from another question', () => {
    expect(() => recordAnswer(q1, 'u1-05-q2-a', 'r1')).toThrow(/not part of/)
  })
})

describe('saved answers after content changes', () => {
  const answer = recordAnswer(q1, q1.options.find((o) => o.correct)!.id, 'r1')

  it('still point at the same option when options are reordered', () => {
    const b = structuredClone(bundle)
    b.lessons[0].quiz[0].options.reverse()
    const items = indexItems(b)
    expect(answerStatus(answer, items)).toBe('current')
    const chosen = items.get(answer.item)!.options.find((o) => o.id === answer.chose)!
    expect(chosen.correct).toBe(true)
  })

  it('become "outdated" when the question changes meaning', () => {
    const b = structuredClone(bundle)
    b.lessons[0].quiz[0].version += 1
    const items = indexItems(b)
    expect(answerStatus(answer, items)).toBe('outdated')
    const progress: Progress = { progress_format: PROGRESS_FORMAT, answers: [answer], writing: [] }
    expect(latestCurrent(progress, items).size).toBe(0)
  })

  it('become "retired" when the question is retired', () => {
    const b = structuredClone(bundle)
    b.lessons[0].quiz[0].retired = true
    expect(answerStatus(answer, indexItems(b))).toBe('retired')
  })

  it('keep only the latest current answer per item', () => {
    const wrong = q1.options.find((o) => !o.correct)!
    const early = { ...recordAnswer(q1, wrong.id, 'r1'), at: '2026-11-01T00:00:00.000Z' }
    const late = { ...answer, at: '2026-11-02T00:00:00.000Z' }
    const progress: Progress = { progress_format: PROGRESS_FORMAT, answers: [late, early], writing: [] }
    expect(latestCurrent(progress, indexItems(bundle)).get(q1.id)!.correct).toBe(true)
  })
})

describe('reading saved progress', () => {
  it('turns junk into empty progress', () => {
    expect(parseProgress(null).answers).toEqual([])
    expect(parseProgress({ answers: [{ nonsense: 1 }] }).answers).toEqual([])
  })

  it('refuses progress from a newer app version, so it is not overwritten', () => {
    expect(() => parseProgress({ progress_format: PROGRESS_FORMAT + 1, answers: [] })).toThrow(/newer version/)
  })
})

describe('browser store', () => {
  it('saves and loads', async () => {
    const s = browserStore(fakeStorage())
    const p = parseProgress({ answers: [recordAnswer(q1, q1.options[0].id, 'r1')] })
    await s.save(p)
    expect((await s.load()).answers).toHaveLength(1)
  })

  it('works with storage blocked: loads empty, and save says it failed', async () => {
    const s = browserStore(null)
    expect((await s.load()).answers).toEqual([])
    await expect(s.save(parseProgress(null))).rejects.toThrow(/not saving/)
  })

  it('works when reading storage throws', async () => {
    const s = browserStore({
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {},
    })
    expect((await s.load()).answers).toEqual([])
  })

  it('keeps damaged data aside instead of losing it', async () => {
    const storage = fakeStorage({ 'reason-room:progress': '{not json' })
    const s = browserStore(storage)
    expect((await s.load()).answers).toEqual([])
    expect(storage.data['reason-room:progress:damaged']).toBe('{not json')
  })
})

describe('the exported report', () => {
  const task = bundle.lessons[0].writing[0]
  const progress: Progress = {
    progress_format: PROGRESS_FORMAT,
    answers: [recordAnswer(q1, q1.options.find((o) => o.correct)!.id, 'r1', new Date('2026-11-14T08:00:00Z'))],
    // Backticks in a written answer must not break the backup block.
    writing: [{ task: task.id, task_version: task.version, text: 'Line one\n```\nline ``` two', ticked: [0], at: '2026-11-14T09:00:00Z', release: 'r1' }],
  }
  const md = progressReport(progress, bundle, new Date('2026-11-14T10:00:00Z'))

  it('is readable: lesson title, the question, the chosen option, the written answer', () => {
    expect(md).toContain(`## ${bundle.lessons[0].title}`)
    expect(md).toContain('✓ Which of these is a matter of taste?')
    expect(md).toContain('You chose: I enjoy working with music on.')
    expect(md).toContain('> Line one')
    expect(md).toContain('Checklist ticked: 1 of 3.')
  })

  it('gives back exactly the saved data', () => {
    expect(readBackup(md)).toEqual(progress)
  })

  it('refuses a file without backup data', () => {
    expect(() => readBackup('# notes')).toThrow(/no backup data/)
  })
})
