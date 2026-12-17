import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadContent } from '../../scripts/content-lib.ts'
import { earlierAnswerAt, earlierAnswerTimes, earlierWriting, earlierWritings } from './earlier.ts'
import { countsText, missingFrom, previewText, skippedText } from './import.ts'
import { indexItems, MAX_WRITING_CHARS, mergeProgress, recordAnswer, type Progress, type SavedWriting } from './model.ts'
import { MAX_IMPORT_BYTES, progressReport, readBackupStrict } from './report.ts'

const bundle = loadContent(join(import.meta.dirname, '..', '..', 'content'))
const items = indexItems(bundle)
const q1 = bundle.lessons[0].quiz[0]
const q2 = bundle.lessons[0].quiz[1]
const task = bundle.lessons.flatMap((l) => l.writing)[0]
const NOW = new Date('2026-06-01T12:00:00.000Z')

const writing = (text: string, at = '2026-05-30T10:00:00.000Z'): SavedWriting => ({ task: task.id, task_version: task.version, text, ticked: [0, 2], at, release: 'r1' })
const sample = (): Progress => ({
  progress_format: 1,
  answers: [
    recordAnswer(q1, q1.options[0].id, 'r1', new Date('2026-05-29T08:00:00.000Z')),
    recordAnswer(q2, q2.options[1].id, 'r1', new Date('2026-05-30T08:00:00.000Z')),
  ],
  writing: [writing('First `draft`\nwith ```fences``` and "quotes"')],
})
const file = (p: Progress) => progressReport(p, bundle, NOW)
/** A file whose backup holds this JSON, as the app would write it. */
const fileWith = (data: unknown) => `# Reason Room progress\n\n## Backup data\n\n\`\`\`json\n${JSON.stringify(data, null, 1)}\n\`\`\`\n`

describe('reading an exported file strictly', () => {
  it('round trip: export, then import into an empty store, gives the same records', () => {
    const p = sample()
    const read = readBackupStrict(file(p), NOW)
    expect(read).toEqual({ ok: true, progress: mergeProgress(p), skipped: 0 })
    if (!read.ok) return
    expect(missingFrom(read.progress, { progress_format: 1, answers: [], writing: [] })).toEqual(mergeProgress(p))
  })

  it('importing twice: the second time adds nothing', () => {
    const p = sample()
    const read = readBackupStrict(file(p), NOW)
    if (!read.ok) throw new Error('should read')
    const first = missingFrom(read.progress, { progress_format: 1, answers: [], writing: [] })
    const have = mergeProgress({ progress_format: 1, answers: [], writing: [] }, first)
    expect(missingFrom(read.progress, have)).toEqual({ progress_format: 1, answers: [], writing: [] })
  })

  it('adds only what is missing, and counts it in plain words', () => {
    const p = sample()
    const have: Progress = { progress_format: 1, answers: [p.answers[0]], writing: [] }
    const missing = missingFrom(p, have)
    expect(missing.answers).toEqual([p.answers[1]])
    expect(countsText(missing)).toBe('1 answer and 1 writing answer')
    expect(countsText({ progress_format: 1, answers: [p.answers[0], p.answers[1]], writing: [writing('a'), writing('b')] })).toBe('2 answers and 2 writing answers')
    expect(countsText({ progress_format: 1, answers: [], writing: [writing('a')] })).toBe('1 writing answer')
    expect(previewText(missing)).toBe('This file has 1 answer and 1 writing answer that are not here yet.')
    expect(previewText({ progress_format: 1, answers: [p.answers[0]], writing: [] })).toBe('This file has 1 answer that is not here yet.')
    expect(skippedText(1)).toBe('1 record could not be read and was left out.')
    expect(skippedText(2)).toBe('2 records could not be read and were left out.')
  })

  it('accepts Windows line endings', () => {
    const p = sample()
    const read = readBackupStrict(file(p).replace(/\n/g, '\r\n'), NOW)
    expect(read).toMatchObject({ ok: true, skipped: 0 })
    if (read.ok) expect(read.progress).toEqual(mergeProgress(p))
  })

  it('gives a plain message for a file that is not ours, damaged, or too new', () => {
    const plain = (r: ReturnType<typeof readBackupStrict>) => (r.ok ? 'ok' : r.message)
    expect(plain(readBackupStrict('just some notes', NOW))).toBe('This is not a Reason Room progress file.')
    expect(plain(readBackupStrict('', NOW))).toBe('This is not a Reason Room progress file.')
    expect(plain(readBackupStrict(fileWith({ hello: 1 }), NOW))).toBe('This is not a Reason Room progress file.')
    expect(plain(readBackupStrict('## Backup data\n\n```json\n{ not json\n```\n', NOW))).toMatch(/damaged/)
    expect(plain(readBackupStrict('## Backup data\n\nno block here', NOW))).toMatch(/damaged/)
    expect(plain(readBackupStrict(fileWith({ progress_format: 1, answers: 'no' }), NOW))).toMatch(/damaged/)
    expect(plain(readBackupStrict(fileWith({ progress_format: 1, answers: [], writing: {} }), NOW))).toMatch(/damaged/)
    expect(plain(readBackupStrict(fileWith({ progress_format: 2, answers: [], writing: [] }), NOW))).toBe('This file was saved by a newer version of Reason Room. Please open it with the newer version.')
    for (const text of ['x', '## Backup data\n\n```json\n{ not json\n```\n', fileWith([1, 2])]) {
      expect(plain(readBackupStrict(text, NOW))).not.toMatch(/JSON|Unexpected|SyntaxError|token/i)
    }
  })

  it('refuses a file over 5 MB', () => {
    const big = file(sample()) + ' '.repeat(MAX_IMPORT_BYTES)
    expect(readBackupStrict(big, NOW)).toEqual({ ok: false, message: 'This file is too big. A Reason Room progress file is much smaller.' })
  })

  it('leaves out and counts records that are too big or odd, and keeps the good ones', () => {
    const good = sample()
    const a = good.answers[0]
    const w = good.writing[0]
    const odd = {
      progress_format: 1,
      answers: [
        a,
        good.answers[1],
        { ...a, item: 'x'.repeat(101) }, // id too long
        { ...a, release: 'r'.repeat(101) }, // release too long
        { ...a, at: '2026-05-29' }, // not the ISO form we write
        { ...a, at: '2026-05-29T08:00:00Z' }, // not exactly our form
        { ...a, at: '2026-06-03T12:00:00.001Z' }, // more than a day ahead
        { ...a, correct: 'yes' },
        'text',
        null,
      ],
      writing: [
        w,
        { ...w, text: 'x'.repeat(MAX_WRITING_CHARS + 1) },
        { ...w, ticked: Array.from({ length: 51 }, (_, i) => i) },
        { ...w, task: 't'.repeat(101) },
        { ...w, at: 'yesterday' },
      ],
    }
    const read = readBackupStrict(fileWith(odd), NOW)
    expect(read).toMatchObject({ ok: true, skipped: 12 })
    if (!read.ok) return
    expect(read.progress.answers).toHaveLength(2)
    expect(read.progress.writing).toHaveLength(1)
    // the limits themselves are allowed
    const edge = { ...w, text: 'x'.repeat(MAX_WRITING_CHARS), ticked: Array.from({ length: 50 }, (_, i) => i), at: '2026-06-02T12:00:00.000Z' }
    expect(readBackupStrict(fileWith({ progress_format: 1, answers: [{ ...a, item: 'i'.repeat(100) }], writing: [edge] }), NOW)).toMatchObject({ ok: true, skipped: 0 })
  })

  it('rebuilds each record from the known fields only', () => {
    const a = { ...sample().answers[0], extra: 'bad', __proto__: { x: 1 } }
    const read = readBackupStrict(fileWith({ progress_format: 1, answers: [a], writing: [{ ...writing('t'), note: 'bad' }] }), NOW)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(Object.keys(read.progress.answers[0]).sort()).toEqual(['at', 'chose', 'correct', 'item', 'item_version', 'release'])
    expect(Object.keys(read.progress.writing[0]).sort()).toEqual(['at', 'release', 'task', 'task_version', 'text', 'ticked'])
  })
})

describe('answers to an earlier version', () => {
  const withAnswers = (...answers: Progress['answers']): Progress => ({ progress_format: 1, answers, writing: [] })
  // The test content is version 1 everywhere, so a "newer" copy of the question is made here.
  const bumped = structuredClone(bundle)
  bumped.lessons[0].quiz[0].version = 2
  const bumpedItems = indexItems(bumped)
  const earlier = (when: string) => ({ ...recordAnswer(q1, q1.options[0].id, 'r0', new Date(when)), item_version: 1 })

  it('finds the newest earlier answer when there is no current one', () => {
    const p = withAnswers(earlier('2026-04-01T10:00:00.000Z'), earlier('2026-04-05T10:00:00.000Z'))
    expect(earlierAnswerAt(p, bumpedItems, q1.id)).toBe('2026-04-05T10:00:00.000Z')
    expect(earlierAnswerAt(p, items, q1.id)).toBeUndefined() // same version: it is current
  })

  it('is gone once the current version is answered', () => {
    const now = { ...recordAnswer(bumped.lessons[0].quiz[0], q1.options[0].id, 'r1', new Date('2026-04-09T10:00:00.000Z')) }
    expect(earlierAnswerAt(withAnswers(earlier('2026-04-01T10:00:00.000Z'), now), bumpedItems, q1.id)).toBeUndefined()
  })

  it('does not mention retired or unknown questions', () => {
    const p = withAnswers({ ...earlier('2026-04-01T10:00:00.000Z'), item: 'gone-q1' })
    expect(earlierAnswerAt(p, bumpedItems, 'gone-q1')).toBeUndefined()
    const retired = structuredClone(bumped)
    retired.lessons[0].quiz[0].retired = true
    expect(earlierAnswerAt(withAnswers(earlier('2026-04-01T10:00:00.000Z')), indexItems(retired), q1.id)).toBeUndefined()
  })

  it('finds an earlier writing answer, and not when the current version has one', () => {
    const t = { id: task.id, version: task.version + 1 }
    const p: Progress = { progress_format: 1, answers: [], writing: [writing('old')] }
    expect(earlierWriting(p, t)?.text).toBe('old')
    expect(earlierWriting(p, task)).toBeUndefined()
    expect(earlierWriting({ ...p, writing: [...p.writing, { ...writing('new'), task_version: t.version }] }, t)).toBeUndefined()
    expect(earlierWriting(p, { id: 'other', version: 1 })).toBeUndefined()
  })
})

describe('finding earlier answers in a long history', () => {
  it('is quick and right with 30,000 answers to one question', () => {
    const bumped = structuredClone(bundle)
    bumped.lessons[0].quiz[0].version = 2
    const outdated = Array.from({ length: 30_000 }, (_, i) => ({ ...recordAnswer(q1, q1.options[0].id, 'r0', new Date(2026, 0, 1, 0, i)), item_version: 1 }))
    const t0 = performance.now()
    const times = earlierAnswerTimes({ progress_format: 1, answers: outdated, writing: [] }, indexItems(bumped))
    const writings = earlierWritings({ progress_format: 1, answers: [], writing: Array.from({ length: 30_000 }, (_, i) => ({ ...writing('t'), at: new Date(2026, 0, 1, 0, i).toISOString(), task_version: 1 })) }, [{ id: task.id, version: 2 }])
    const ms = performance.now() - t0
    expect(times.get(q1.id)).toBe(new Date(2026, 0, 1, 0, 29_999).toISOString())
    expect(writings.get(task.id)?.at).toBe(new Date(2026, 0, 1, 0, 29_999).toISOString())
    expect(ms).toBeLessThan(1500)
  })
})
