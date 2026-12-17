// Import (private page only): loads an exported progress file back in.
// The file is read in this page and never sent anywhere, and its text is never shown, only counts.
// Nothing is saved until "Add them" is pressed, and nothing already saved is replaced or removed.

import { useRef, useState } from 'react'
import { countsText, missingFrom, previewText, skippedText } from '../progress/import.ts'
import { isEmpty, type Progress } from '../progress/model.ts'
import { MAX_IMPORT_BYTES, readBackupStrict } from '../progress/report.ts'
import type { NewRecords } from '../progress/store.ts'

type Step =
  | { kind: 'idle' }
  | { kind: 'problem'; message: string }
  // `file` is what the file holds. What is missing is worked out from it and the current progress on every draw,
  // so an answer saved meanwhile is counted. `tried` is what the last press of "Add them" tried to add.
  | { kind: 'preview'; file: Progress; skipped: number; adding: boolean; failed?: string; tried?: string }
  | { kind: 'added'; counts: string; skipped: number }

export function ImportTool({ progress, add }: { progress: Progress; add: (records: NewRecords) => Promise<void> }) {
  const [step, setStep] = useState<Step>({ kind: 'idle' })
  const input = useRef<HTMLInputElement>(null)
  // Each choice of a file gets a number. A slow earlier read or save can't change what a later choice shows.
  const latest = useRef(0)
  const saving = step.kind === 'preview' && step.adding

  const pick = async (file: File | undefined) => {
    if (!file) return
    const mine = ++latest.current
    setStep({ kind: 'idle' }) // the earlier preview can't be used on a new file
    if (file.size > MAX_IMPORT_BYTES) return setStep({ kind: 'problem', message: 'This file is too big. A Reason Room progress file is much smaller.' })
    let text: string
    try {
      text = await file.text()
    } catch {
      if (mine === latest.current) setStep({ kind: 'problem', message: 'This file could not be read.' })
      return
    }
    if (mine !== latest.current) return
    const read = readBackupStrict(text)
    if (!read.ok) return setStep({ kind: 'problem', message: read.message })
    setStep({ kind: 'preview', file: read.progress, skipped: read.skipped, adding: false })
  }

  const addThem = async (s: Extract<Step, { kind: 'preview' }>, missing: Progress) => {
    const mine = ++latest.current
    const tried = countsText(missing)
    setStep({ ...s, adding: true, failed: undefined, tried })
    try {
      await add({ answers: missing.answers, writing: missing.writing })
      if (mine === latest.current) setStep({ kind: 'added', counts: tried, skipped: s.skipped })
    } catch (e) {
      if (mine === latest.current) setStep({ ...s, adding: false, tried, failed: e instanceof Error ? e.message : 'Saving failed.' })
    }
  }

  // What the file would still add, now. When a press of "Add them" failed and its records were saved later
  // (by an ordinary answer), nothing is missing any more, and the preview turns into the "Added" message.
  const missing = step.kind === 'preview' ? missingFrom(step.file, progress) : undefined
  const savedLater = step.kind === 'preview' && step.tried !== undefined && !step.adding && missing !== undefined && isEmpty(missing)

  const close = () => setStep({ kind: 'idle' })
  return (
    <div className="import">
      <button type="button" disabled={saving} onClick={() => input.current?.click()}>
        Import progress
      </button>
      <input
        ref={input}
        type="file"
        accept=".md,text/markdown,text/plain"
        aria-label="Progress file"
        hidden
        disabled={saving}
        onChange={(e) => {
          void pick(e.target.files?.[0])
          e.target.value = '' // so the same file can be picked again
        }}
      />
      {step.kind === 'problem' && (
        <p className="problem" role="alert">
          {step.message}
        </p>
      )}
      {step.kind === 'preview' && missing && !savedLater && (
        <div role="status">
          {isEmpty(missing) ? <p>Everything in this file is already here.</p> : <p>{previewText(missing)}</p>}
          {step.skipped > 0 && <p className="note">{skippedText(step.skipped)}</p>}
          {step.failed && (
            <p className="problem" role="alert">
              Not saved yet: {step.failed.replace(/\.$/, '')}. Press “Add them” to try again. The page also tries again when it saves your next answer.
            </p>
          )}
          {!isEmpty(missing) && (
            <button type="button" disabled={step.adding} onClick={() => void addThem(step, missing)}>
              {step.adding ? 'Adding…' : 'Add them'}
            </button>
          )}
          <button type="button" disabled={step.adding} onClick={close}>
            {isEmpty(missing) ? 'Close' : 'Cancel'}
          </button>
        </div>
      )}
      {(step.kind === 'added' || savedLater) && (
        <div role="status">
          <p>Added {step.kind === 'added' ? step.counts : step.tried}.</p>
          <p className="note">Reload the page to see them in the lessons. Save anything you are writing first.</p>
          {step.skipped > 0 && <p className="note">{skippedText(step.skipped)}</p>}
          <button type="button" onClick={close}>
            Close
          </button>
        </div>
      )}
    </div>
  )
}
