// The bare-bones screens shared by both apps (step 1b: proves the content
// contract works; the real design comes in step 4).

import { useEffect, useMemo, useState } from 'react'
import Markdown from 'react-markdown'
import type { Answerable, ContentBundle, Lesson, WritingTask } from '../content/types.ts'
import { emptyProgress, indexItems, latestCurrent, recordAnswer, type Progress, type SavedWriting } from '../progress/model.ts'
import type { ProgressStore } from '../progress/store.ts'

export interface Extras {
  /** Private page only: AI feedback on a writing answer. */
  aiFeedback?: (task: WritingTask, answer: string) => Promise<string>
  /** Private page only: save all progress as a file. */
  exportProgress?: (p: Progress) => Promise<void>
}

type Status = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string }

export function App({ bundle, store, extras = {} }: { bundle: ContentBundle; store: ProgressStore; extras?: Extras }) {
  const [progress, setProgress] = useState<Progress>(emptyProgress)
  const [status, setStatus] = useState<Status>({ kind: 'loading' })
  const [saveProblem, setSaveProblem] = useState<string | null>(null)
  const items = useMemo(() => indexItems(bundle), [bundle])

  useEffect(() => {
    store.load().then(
      (p) => {
        setProgress(p)
        setStatus({ kind: 'ready' })
      },
      (e: Error) => setStatus({ kind: 'error', message: e.message }),
    )
  }, [store])

  const update = (next: Progress) => {
    setProgress(next)
    store.save(next).then(
      () => setSaveProblem(null),
      (e: Error) => setSaveProblem(e.message),
    )
  }

  const answer = (item: Answerable, optionId: string) =>
    update({ ...progress, answers: [...progress.answers, recordAnswer(item, optionId, bundle.content_release)] })

  const saveWriting = (w: SavedWriting) => update({ ...progress, writing: [...progress.writing, w] })

  if (status.kind === 'loading') return <p className="note">Loading your progress…</p>
  if (status.kind === 'error') return <p className="problem">Couldn't load your progress: {status.message}</p>

  const latest = latestCurrent(progress, items)
  const lessons = bundle.units.flatMap((u) => u.lessons.map((id) => bundle.lessons.find((l) => l.id === id)!))

  return (
    <main>
      <header>
        <h1>Reason Room</h1>
        <p className="note">
          Progress is saved in {store.where}. Content release {bundle.content_release}.
        </p>
        {saveProblem && <p className="problem" role="alert">Not saved: {saveProblem}</p>}
        {extras.exportProgress && (
          <button type="button" onClick={() => extras.exportProgress!(progress).catch((e: Error) => setSaveProblem(e.message))}>
            Export my progress
          </button>
        )}
      </header>
      {lessons.map((lesson) => (
        <LessonView key={lesson.id} lesson={lesson} latest={latest} onAnswer={answer} onWriting={saveWriting} release={bundle.content_release} extras={extras} />
      ))}
      <section>
        <h2>Spot the flaw</h2>
        {bundle.flaws.filter((f) => !f.retired).map((f) => (
          <Choice key={f.id} item={f} prompt={f.argument} chosen={latest.get(f.id)?.chose} onAnswer={answer} />
        ))}
      </section>
    </main>
  )
}

function LessonView(props: {
  lesson: Lesson
  latest: Map<string, { chose: string }>
  onAnswer: (item: Answerable, optionId: string) => void
  onWriting: (w: SavedWriting) => void
  release: string
  extras: Extras
}) {
  const { lesson } = props
  return (
    <article>
      <h2>{lesson.title}</h2>
      <p className="note">
        {lesson.minutes} min · You will practice: {lesson.skill}
      </p>
      <Markdown skipHtml>{lesson.body}</Markdown>
      {lesson.key_terms.length > 0 && (
        <dl>
          {lesson.key_terms.map((t) => (
            <div key={t.term}>
              <dt>{t.term}</dt>
              <dd>{t.meaning}</dd>
            </div>
          ))}
        </dl>
      )}
      <h3>Quiz</h3>
      {lesson.quiz.filter((q) => !q.retired).map((q) => (
        <Choice key={q.id} item={q} prompt={q.prompt} chosen={props.latest.get(q.id)?.chose} onAnswer={props.onAnswer} />
      ))}
      {lesson.writing.filter((t) => !t.retired).map((t) => (
        <Writing key={t.id} task={t} onSave={props.onWriting} release={props.release} aiFeedback={props.extras.aiFeedback} />
      ))}
    </article>
  )
}

function Choice({ item, prompt, chosen, onAnswer }: { item: Answerable; prompt: string; chosen?: string; onAnswer: (item: Answerable, optionId: string) => void }) {
  const [picked, setPicked] = useState<string | undefined>(chosen)
  return (
    <fieldset className="choice">
      <legend>
        <Markdown skipHtml>{prompt}</Markdown>
      </legend>
      {item.options.map((o) => {
        const revealed = picked !== undefined
        return (
          <div key={o.id} className={revealed ? (o.correct ? 'opt right' : o.id === picked ? 'opt wrong' : 'opt') : 'opt'}>
            <label>
              <input
                type="radio"
                name={item.id}
                checked={picked === o.id}
                disabled={revealed}
                onChange={() => {
                  setPicked(o.id)
                  onAnswer(item, o.id)
                }}
              />{' '}
              {o.text}
            </label>
            {revealed && <p className="why">{o.correct ? 'Correct. ' : ''}{o.why}</p>}
          </div>
        )
      })}
      {picked !== undefined && (
        <button type="button" onClick={() => setPicked(undefined)}>
          Try again
        </button>
      )}
    </fieldset>
  )
}

function Writing({ task, onSave, release, aiFeedback }: { task: WritingTask; onSave: (w: SavedWriting) => void; release: string; aiFeedback?: Extras['aiFeedback'] }) {
  const [text, setText] = useState('')
  const [shown, setShown] = useState(false)
  const [ticked, setTicked] = useState<number[]>([])
  const [feedback, setFeedback] = useState<{ state: 'idle' | 'waiting' | 'done' | 'error'; text?: string }>({ state: 'idle' })
  const [hintsShown, setHintsShown] = useState(0)
  // What was last saved, so the button can say "Saved" and not save the same answer twice.
  const [saved, setSaved] = useState<{ text: string; ticked: number[] } | null>(null)
  const hints = task.hints ?? []
  return (
    <section className="writing">
      <h3>Writing task</h3>
      <Markdown skipHtml>{task.task}</Markdown>
      {!shown && (
        <>
          <p className="note">A good answer:</p>
          <ul className="note">
            {task.checklist.map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        </>
      )}
      {hints.slice(0, hintsShown).map((h, i) => (
        <p key={i} className="hint">
          <strong>Hint {i + 1}:</strong> {h}
        </p>
      ))}
      {hintsShown < hints.length && (
        <button type="button" onClick={() => setHintsShown(hintsShown + 1)}>
          {hintsShown === 0 ? 'Show a hint' : 'Show another hint'} ({hintsShown + 1} of {hints.length})
        </button>
      )}
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} aria-label="Your answer" />
      <button type="button" disabled={text.trim() === ''} onClick={() => setShown(true)}>
        Compare with a model answer
      </button>
      {shown && (
        <>
          <h4>Model answer</h4>
          <Markdown skipHtml>{task.model_answer}</Markdown>
          <h4>Check your answer</h4>
          {task.checklist.map((c, i) => (
            <label key={i} className="check">
              <input type="checkbox" checked={ticked.includes(i)} onChange={(e) => setTicked(e.target.checked ? [...ticked, i] : ticked.filter((x) => x !== i))} /> {c}
            </label>
          ))}
          <button
            type="button"
            disabled={saved !== null && saved.text === text && saved.ticked === ticked}
            onClick={() => {
              onSave({ task: task.id, task_version: task.version, text, ticked, at: new Date().toISOString(), release })
              setSaved({ text, ticked })
            }}
          >
            {saved !== null && saved.text === text && saved.ticked === ticked ? 'Saved ✓' : 'Save my answer'}
          </button>
          {aiFeedback && (
            <button
              type="button"
              disabled={feedback.state === 'waiting'}
              onClick={() => {
                setFeedback({ state: 'waiting' })
                aiFeedback(task, text).then(
                  (t) => setFeedback({ state: 'done', text: t }),
                  (e: Error) => setFeedback({ state: 'error', text: e.message }),
                )
              }}
            >
              {feedback.state === 'waiting' ? 'Asking…' : 'Get AI feedback'}
            </button>
          )}
          {feedback.state === 'done' && <div className="feedback"><Markdown skipHtml>{feedback.text}</Markdown></div>}
          {feedback.state === 'error' && <p className="problem">AI feedback failed: {feedback.text}</p>}
        </>
      )}
    </section>
  )
}
