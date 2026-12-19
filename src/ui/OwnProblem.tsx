// The screen parts for "My own problem" (private page only). Nothing typed here
// is saved: see own-problem-state.ts. This file has no save, store, or export.

import Markdown from 'react-markdown'
import type { WritingTask } from '../content/types.ts'
import { askedKey, DEFAULT_CONTEXT_LABEL, OWN_ANSWER_MAX, OWN_CONTEXT_MAX, OWN_NOTE, type OwnState } from './own-problem-state.ts'

/** The "The given case" / "My own problem" switch. */
export function OwnSwitch({ own }: { own: OwnState }) {
  return (
    <div role="group" aria-label="Which problem to write about">
      <button type="button" aria-pressed={own.mode === 'given'} disabled={own.mode === 'given'} onClick={() => own.setMode('given')}>
        The given case
      </button>{' '}
      <button type="button" aria-pressed={own.mode === 'own'} disabled={own.mode === 'own'} onClick={() => own.setMode('own')}>
        My own problem
      </button>
    </div>
  )
}

export function OwnProblemView({ task, own }: { task: Pick<WritingTask, 'own_problem'>; own: OwnState }) {
  const block = task.own_problem
  if (!block) return null
  const hints = block.hints ?? []
  const contextLabel = block.context_label ?? DEFAULT_CONTEXT_LABEL
  const waiting = own.feedback.state === 'waiting'
  return (
    <div className="own-problem">
      <p className="note">{OWN_NOTE}</p>
      <p className="note">A good answer:</p>
      <ul className="note">
        {block.checklist.map((c, i) => <li key={i}>{c}</li>)}
      </ul>
      {hints.slice(0, own.hintsShown).map((h, i) => (
        <p key={i} className="hint">
          <strong>Hint {i + 1}:</strong> {h}
        </p>
      ))}
      {own.hintsShown < hints.length && (
        <button type="button" onClick={() => own.setHintsShown(own.hintsShown + 1)}>
          {own.hintsShown === 0 ? 'Show a hint' : 'Show another hint'} ({own.hintsShown + 1} of {hints.length})
        </button>
      )}
      <label>
        {contextLabel}
        <textarea value={own.context} onChange={(e) => own.setContext(e.target.value)} rows={4} maxLength={OWN_CONTEXT_MAX} aria-label={contextLabel} />
      </label>
      <textarea value={own.answer} onChange={(e) => own.setAnswer(e.target.value)} rows={6} maxLength={OWN_ANSWER_MAX} aria-label="Your answer" />
      <h4>Check your answer</h4>
      {block.checklist.map((c, i) => (
        <label key={i} className="check">
          <input type="checkbox" checked={own.ticked.includes(i)} onChange={(e) => own.setTicked(e.target.checked ? [...own.ticked, i] : own.ticked.filter((x) => x !== i))} /> {c}
        </label>
      ))}
      <button type="button" disabled={waiting || own.answer.trim() === ''} onClick={own.getFeedback}>
        {waiting ? 'Asking…' : 'Get AI feedback'}
      </button>{' '}
      <button type="button" disabled={own.context === '' && own.answer === ''} onClick={own.copyText}>
        Copy my text
      </button>
      {own.copy === 'done' && <p className="note">Copied.</p>}
      {own.copy === 'failed' && <p className="problem">Could not copy. Select the text in the boxes and copy it yourself.</p>}
      {own.feedback.state === 'done' && (
        <div className="feedback">
          {own.feedback.key !== askedKey(own.context, own.answer) && <p className="note">This feedback is for an earlier version of your text. Ask again to check the new one.</p>}
          {/* No links, images or HTML: her text went to an AI, so its reply must not be able to open or load anything. */}
          <Markdown skipHtml disallowedElements={['img', 'a']} unwrapDisallowed>{own.feedback.text}</Markdown>
        </div>
      )}
      {own.feedback.state === 'error' && <p className="problem">AI feedback failed: {own.feedback.text}</p>}
    </div>
  )
}
