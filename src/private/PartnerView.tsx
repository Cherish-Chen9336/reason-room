// The practice partner screen (private page only). Nothing typed here is saved: see
// partner-state.ts. This file has no save, store, or export, and is never given one.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Markdown from 'react-markdown'
import { PARTNER_CHECKLIST, PARTNER_NOTE, ROLE_LABEL, SITUATIONS, type Role, type Situation } from './partner-situations.ts'
import {
  canFinish,
  canStart,
  createPartnerController,
  PARTNER_NOTES_MAX,
  PARTNER_QUESTIONS,
  PARTNER_TURN_MAX,
  questionsAsked,
  youTurns,
  type PartnerDeps,
} from './partner-state.ts'


const browserWriteText = (text: string): Promise<void> => navigator.clipboard.writeText(text)

function usePartner(deps: Pick<PartnerDeps, 'askPartner' | 'askFeedback'>) {
  const [c] = useState(() => createPartnerController())
  const writeText = typeof navigator !== 'undefined' && navigator.clipboard ? browserWriteText : undefined
  useEffect(() => {
    c.setDeps({ ...deps, writeText })
  })
  useEffect(() => () => c.unmount(), [c])
  return { c, s: useSyncExternalStore(c.subscribe, c.getState, c.getState) }
}

function SituationFacts({ s }: { s: Situation }) {
  return (
    <div className="partner-case">
      <p>
        <strong>The listener:</strong> {s.listener}
      </p>
      <p>
        <strong>What the listener has said:</strong>
      </p>
      <ul>
        {s.said.map((x, i) => <li key={i}>{x}</li>)}
      </ul>
      <p>
        <strong>Your request:</strong> {s.request}
      </p>
      <p>
        <strong>Your facts:</strong>
      </p>
      <ul>
        {s.facts.map((x, i) => <li key={i}>{x}</li>)}
      </ul>
      <p>
        <strong>One fact that goes against your request:</strong> {s.against}
      </p>
    </div>
  )
}

export function PartnerScreen({ deps }: { deps: Pick<PartnerDeps, 'askPartner' | 'askFeedback'> }) {
  const { c, s } = usePartner(deps)
  const draftRef = useRef<HTMLTextAreaElement>(null)
  const finishRef = useRef<HTMLButtonElement>(null)
  const retryRef = useRef<HTMLButtonElement>(null)
  const feedbackRef = useRef<HTMLDivElement>(null)
  const setupRef = useRef<HTMLHeadingElement>(null)
  const newTalkRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  const waiting = s.request.state === 'waiting'
  const given = SITUATIONS.find((x) => x.id === s.choice)
  const lastPartner = [...s.turns].reverse().find((t) => t.speaker === 'partner')
  const asked = questionsAsked(s.turns)

  // Focus goes somewhere sensible after each change, never on the first draw.
  const before = useRef({ stage: s.stage, waiting, req: s.request.state, fb: s.feedback.state, confirm: s.confirmClear })
  useEffect(() => {
    const was = before.current
    before.current = { stage: s.stage, waiting, req: s.request.state, fb: s.feedback.state, confirm: s.confirmClear }
    if (s.stage === 'setup' && was.stage !== 'setup') setupRef.current?.focus()
    else if (s.confirmClear !== was.confirm) (s.confirmClear ? confirmRef.current : newTalkRef.current)?.focus()
    else if (was.stage === 'setup' && s.stage === 'talking') draftRef.current?.focus()
    else if (s.stage === 'finished') {
      if (was.stage !== 'finished' || was.fb !== s.feedback.state) (s.feedback.state === 'error' ? retryRef.current : feedbackRef.current)?.focus()
    } else if (s.request.state === 'error' && was.req !== 'error') retryRef.current?.focus()
    else if (!was.waiting && waiting) draftRef.current?.focus()
    else if (was.waiting && !waiting) (draftRef.current ?? finishRef.current)?.focus()
  })

  const liveText = lastPartner ? `Partner: ${lastPartner.text}` : ''

  return (
    <div className="partner">
      <p className="note">{PARTNER_NOTE}</p>

      {s.stage === 'setup' && (
        <>
          <h3 ref={setupRef} tabIndex={-1}>Pick a situation</h3>
          <fieldset className="choice">
            <legend>Situation</legend>
            {SITUATIONS.map((x) => (
              <div key={x.id}>
                <label>
                  <input type="radio" name="partner-situation" checked={s.choice === x.id} onChange={() => c.setChoice(x.id)} /> {x.menu}
                </label>
              </div>
            ))}
            <div>
              <label>
                <input type="radio" name="partner-situation" checked={s.choice === 'own'} onChange={() => c.setChoice('own')} /> My own situation
              </label>
            </div>
          </fieldset>
          {given && <SituationFacts s={given} />}
          {s.choice === 'own' && (
            <>
              <fieldset className="choice">
                <legend>Who will you talk to?</legend>
                {(['manager', 'interviewer'] as Role[]).map((r) => (
                  <label key={r} className="check">
                    <input type="radio" name="partner-own-role" checked={s.ownRole === r} onChange={() => c.setOwnRole(r)} /> {r === 'manager' ? 'The listener is a manager' : 'The listener is an interviewer'}
                  </label>
                ))}
              </fieldset>
              <label>
                Write the listener, your request and your facts
                <textarea
                  value={s.notes}
                  onChange={(e) => c.setNotes(e.target.value)}
                  rows={6}
                  maxLength={PARTNER_NOTES_MAX}
                  aria-label="Write the listener, your request and your facts"
                />
              </label>
              <p className="note">Up to {PARTNER_NOTES_MAX} characters. Include the one fact that goes against your request.</p>
            </>
          )}
          <p className="note">A good talk:</p>
          <ul className="note">
            {PARTNER_CHECKLIST.map((x, i) => <li key={i}>{x}</li>)}
          </ul>
          <p className="note">
            You write your opening first. The partner then asks {PARTNER_QUESTIONS} questions, one at a time. After your answer to the last one, the partner gives a decision. Then you get feedback.
          </p>
          <button type="button" disabled={!canStart(s)} onClick={c.start}>
            Start the talk
          </button>
        </>
      )}

      {s.stage !== 'setup' && (
        <details>
          <summary>A good talk: the checklist</summary>
          <ul className="note">
            {PARTNER_CHECKLIST.map((x, i) => <li key={i}>{x}</li>)}
          </ul>
        </details>
      )}

      {s.stage !== 'setup' && s.situation && (
        <details>
          <summary>Your situation: talking with {ROLE_LABEL[s.situation.role]}</summary>
          {given && s.choice !== 'own' ? <SituationFacts s={given} /> : <p className="pre-line">{s.situation.text}</p>}
        </details>
      )}

      {s.stage !== 'setup' && (
        <>
          {/* A polite live region, so a screen reader reads each new partner message. */}
          <div role="status" className="sr-only">{liveText}</div>
          <ol className="talk" aria-label="The talk">
            {s.turns.map((t, i) => (
              <li key={i} className={t.speaker === 'you' ? 'turn you' : 'turn partner'}>
                <strong>{t.speaker === 'you' ? 'You:' : 'Partner:'}</strong> <span className="pre-line">{t.text}</span>
              </li>
            ))}
          </ol>
        </>
      )}

      {(s.stage === 'talking' || s.stage === 'deciding') && (
        <>
          <p id="partner-draft-help">
            {s.turns.length === 0
              ? 'Your opening. Start from what the listener holds, and say what you ask.'
              : s.stage === 'deciding'
                ? 'Your answer to the last question. The partner will then decide.'
                : `Your answer (question ${asked} of ${PARTNER_QUESTIONS} asked).`}
          </p>
          <textarea
            ref={draftRef}
            value={s.draft}
            onChange={(e) => c.setDraft(e.target.value)}
            rows={4}
            maxLength={PARTNER_TURN_MAX}
            readOnly={waiting}
            aria-busy={waiting}
            aria-label="Your message"
            aria-describedby="partner-draft-help"
          />
          <p className="note">Up to {PARTNER_TURN_MAX} characters.</p>
          {s.request.state === 'error' && (
            <p className="problem" role="alert">
              The partner could not answer: {s.request.error}
              {s.draft.trim() !== '' && ' Your text is still in the box.'}
            </p>
          )}
          {s.request.state === 'error' ? (
            <button type="button" ref={retryRef} disabled={s.draft.trim() === ''} onClick={c.send}>
              Try again
            </button>
          ) : (
            <button type="button" disabled={waiting || s.draft.trim() === ''} onClick={c.send}>
              {waiting ? 'Waiting for the partner…' : 'Send'}
            </button>
          )}
        </>
      )}

      {s.stage === 'decided' && <p className="note">The partner has decided. Press “Finish and get feedback” to see how your talk went.</p>}

      {(s.stage === 'talking' || s.stage === 'deciding' || s.stage === 'decided') && (
        <button type="button" ref={finishRef} disabled={!canFinish(s)} onClick={c.finish}>
          Finish and get feedback
        </button>
      )}
      {(s.stage === 'talking' || s.stage === 'deciding') && !canFinish(s) && !waiting && (
        <p className="note">
          {s.draft !== '' && youTurns(s.turns) >= 2 ? 'Send your text first, or clear the box.' : 'You can finish early after you have answered one question.'}
        </p>
      )}

      {s.stage === 'finished' && (
        <div className="feedback" ref={feedbackRef} tabIndex={-1}>
          <h3>Feedback</h3>
          {s.feedback.state === 'waiting' && <p role="status">Asking for feedback…</p>}
          {s.feedback.state === 'error' && (
            <>
              <p className="problem" role="alert">
                AI feedback failed: {s.feedback.error}
              </p>
              <button type="button" ref={retryRef} onClick={c.requestFeedback}>
                Try again
              </button>
            </>
          )}
          {s.feedback.state === 'done' && (
            <>
              {/* No links, images or HTML: her text went to an AI, so its reply must not be able to open or load anything. */}
              <Markdown skipHtml disallowedElements={['img', 'a']} unwrapDisallowed>{s.feedback.text}</Markdown>
              <p className="note">This feedback is from an AI. It can be wrong. Check it against the checklist.</p>
            </>
          )}
        </div>
      )}

      {s.stage !== 'setup' && (
        <p>
          <button type="button" disabled={s.turns.length === 0 && s.feedback.state === 'idle'} onClick={c.copyText}>
            Copy the talk
          </button>
          {s.confirmClear ? (
            <>
              <button type="button" ref={confirmRef} onClick={c.confirmNewTalk}>
                Clear this talk and start again?
              </button>
              <button type="button" onClick={c.cancelNewTalk}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" ref={newTalkRef} onClick={c.newTalk}>
              Start a new talk
            </button>
          )}
        </p>
      )}
      {s.copy === 'done' && <p className="note" role="status">Copied.</p>}
      {s.copy === 'failed' && <p className="problem">Could not copy. Select the text on the screen and copy it yourself.</p>}
    </div>
  )
}
