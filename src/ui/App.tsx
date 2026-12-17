// The bare-bones screens shared by both apps (step 1b: proves the content
// contract works; the real design comes in step 4).

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import { OwnProblemView, OwnSwitch } from './OwnProblem.tsx'
import { useOwnProblem, type AskOwn } from './own-problem-state.ts'
import { ReadInBookBox } from './ReadInBook.tsx'
import type { Answerable, ContentBundle, FlawItem, Lesson, WritingTask } from '../content/types.ts'
import { emptyProgress, indexItems, latestCurrent, latestWriting, MAX_WRITING_CHARS, mergeProgress, recordAnswer, type Progress, type SavedWriting } from '../progress/model.ts'
import { toProgress, type NewRecords, type ProgressStore } from '../progress/store.ts'
import { flawsFor, lessonSections, pages, type Page, type Section } from './toc.ts'

/** An extra screen after the lessons. The page only draws it; what it does is none of the page's business. */
export interface ExtraScreen {
  /** Must not be the id of a lesson or of a section. If it is, the screen is left out. */
  id: string
  label: string
  render: () => ReactNode
}

export interface Extras {
  /** Private page only: one extra screen at the end of the contents list. */
  extraScreen?: ExtraScreen
  /** Private page only: AI feedback on a writing answer. */
  aiFeedback?: (task: WritingTask, answer: string) => Promise<string>
  /** Private page only: AI feedback on the learner's own problem. Never saved. */
  aiFeedbackOwn?: AskOwn
  /** Private page only: save all progress as a file. */
  exportProgress?: (p: Progress) => Promise<void>
}

type Status = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string }

export function App({ bundle, store, extras = {} }: { bundle: ContentBundle; store: ProgressStore; extras?: Extras }) {
  const [progress, setProgress] = useState<Progress>(emptyProgress)
  const [status, setStatus] = useState<Status>({ kind: 'loading' })
  const [saveProblem, setSaveProblem] = useState<string | null>(null)
  const [unreadable, setUnreadable] = useState(0)
  const [place, setPlace] = useState(readPlace)
  const [scrollTo, setScrollTo] = useState<{ id: string } | null>(null)
  const items = useMemo(() => indexItems(bundle), [bundle])
  const lessons = useMemo(
    () => bundle.units.flatMap((u) => u.lessons.map((id) => bundle.lessons.find((l) => l.id === id)!)).filter((l) => !l.retired),
    [bundle],
  )
  const sectionsOf = useMemo(() => new Map(lessons.map((l) => [l.id, lessonSections(l, bundle.flaws)])), [lessons, bundle])

  useEffect(() => {
    store.load().then(
      (r) => {
        setProgress(r.progress)
        setUnreadable(r.rejected)
        if (r.problem) setSaveProblem(r.problem)
        setStatus({ kind: 'ready' })
      },
      (e: Error) => setStatus({ kind: 'error', message: e.message }),
    )
  }, [store])

  // After a screen change has been drawn, bring the chosen lesson or section
  // into view and move keyboard focus to it, so the place is never lost.
  useEffect(() => {
    if (!scrollTo) return
    const target = document.getElementById(scrollTo.id)
    if (!target) return
    target.scrollIntoView({ block: 'start' })
    target.focus({ preventScroll: true })
  }, [scrollTo])

  /** Shows new records at once, and resolves only when the store confirms they are saved. */
  const add = (records: NewRecords): Promise<void> => {
    setProgress((p) => mergeProgress(p, toProgress(records)))
    return store.add(records).then(
      () => setSaveProblem(null),
      (e: Error) => {
        setSaveProblem(e.message)
        throw e
      },
    )
  }

  const answer = (item: Answerable, optionId: string) => {
    add({ answers: [recordAnswer(item, optionId, bundle.content_release)] }).catch(() => {}) // shown in the header
  }

  const saveWriting = (w: SavedWriting) => add({ writing: [w] })

  if (status.kind === 'loading') return <p className="note">Loading your progress…</p>
  if (status.kind === 'error') return <p className="problem">Couldn't load your progress: {status.message}</p>

  const latest = latestCurrent(progress, items)
  const extra = usableExtra(extras.extraScreen, lessons, sectionsOf)
  const screens = pages(lessons, extra)
  const index = Math.max(0, screens.findIndex((p) => p.id === place))
  const current: Page | undefined = screens[index]
  /** Shows a screen, then brings it (or one of its sections) into view. */
  const go = (pageId: string, sectionId?: string) => {
    setPlace(pageId)
    rememberPlace(pageId)
    setScrollTo({ id: sectionId ?? pageId })
  }

  return (
    <div className="layout">
    <Contents lessons={lessons} sectionsOf={sectionsOf} extra={extra} current={current} onGo={go} />
    <main>
      <header>
        <h1>Reason Room</h1>
        <p className="note">
          Progress is saved in {store.where}. Content release {bundle.content_release}.
        </p>
        {store.warning && <p className="problem" role="alert">{store.warning}</p>}
        {unreadable > 0 && (
          <p className="problem" role="alert">
            {unreadable} saved record(s) could not be read. They are kept untouched. Please tell Claude.
          </p>
        )}
        {saveProblem && <p className="problem" role="alert">Not saved: {saveProblem}</p>}
        {extras.exportProgress && (
          <button type="button" onClick={() => extras.exportProgress!(progress).catch((e: Error) => setSaveProblem(e.message))}>
            Export my progress
          </button>
        )}
      </header>
      {/* Every lesson stays mounted and only the current one is shown, so a
          half-written answer or open feedback survives moving around. */}
      {lessons.map((lesson) => (
        <LessonView key={lesson.id} lesson={lesson} sections={sectionsOf.get(lesson.id)!} shown={current?.id === lesson.id} latest={latest} flaws={bundle.flaws} progress={progress} onAnswer={answer} onWriting={saveWriting} release={bundle.content_release} extras={extras} />
      ))}
      {extra && (
        <article id={extra.id} tabIndex={-1} hidden={current?.id !== extra.id}>
          <h2>{extra.label}</h2>
          {extras.extraScreen!.render()}
        </article>
      )}
      {screens.length === 0 ? <p className="note">No lessons yet.</p> : <PrevNext screens={screens} index={index} onGo={go} />}
    </main>
    </div>
  )
}

/** The extra screen as a page, or nothing if there is none or its id would clash with a lesson or section. */
function usableExtra(screen: ExtraScreen | undefined, lessons: Lesson[], sectionsOf: Map<string, Section[]>): Page | undefined {
  if (!screen) return undefined
  const taken = new Set([...lessons.map((l) => l.id), ...[...sectionsOf.values()].flat().map((s) => s.id)])
  return taken.has(screen.id) ? undefined : { id: screen.id, label: screen.label }
}

const PLACE_KEY = 'reason-room:place'

/** The screen the viewer last had open, in this browser only. Storage can be blocked, so failures are ignored. */
function readPlace(): string | null {
  try {
    return localStorage.getItem(PLACE_KEY)
  } catch {
    return null
  }
}

function rememberPlace(id: string) {
  try {
    localStorage.setItem(PLACE_KEY, id)
  } catch {
    // Not remembered; the page still works.
  }
}

function Contents(props: {
  lessons: Lesson[]
  sectionsOf: Map<string, Section[]>
  extra?: Page
  current?: Page
  onGo: (pageId: string, sectionId?: string) => void
}) {
  const { lessons, sectionsOf, extra, current, onGo } = props
  return (
    <nav className="toc" aria-label="Contents">
      <p className="toc-title">Contents</p>
      <ol>
        {lessons.map((l) => {
          const open = current?.id === l.id
          return (
            <li key={l.id} className={open ? 'open' : undefined}>
              <button type="button" className="toc-link" aria-current={open ? 'page' : undefined} onClick={() => onGo(l.id)}>
                {l.title}
              </button>
              <ul>
                {sectionsOf.get(l.id)!.map((s) => (
                  <li key={s.id}>
                    <button type="button" className="toc-link" onClick={() => onGo(l.id, s.id)}>
                      {s.label}
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
        {extra && (
          <li key={extra.id} className={current?.id === extra.id ? 'open' : undefined}>
            <button type="button" className="toc-link" aria-current={current?.id === extra.id ? 'page' : undefined} onClick={() => onGo(extra.id)}>
              {extra.label}
            </button>
          </li>
        )}
      </ol>
    </nav>
  )
}

function PrevNext({ screens, index, onGo }: { screens: Page[]; index: number; onGo: (pageId: string) => void }) {
  const prev = screens[index - 1]
  const next = screens[index + 1]
  return (
    <nav className="prev-next" aria-label="Previous and next lesson">
      {prev ? (
        <button type="button" onClick={() => onGo(prev.id)}>
          ← {prev.label}
        </button>
      ) : <span />}
      <span className="note">
        {index + 1} / {screens.length}
      </span>
      {next ? (
        <button type="button" onClick={() => onGo(next.id)}>
          {next.label} →
        </button>
      ) : <span />}
    </nav>
  )
}

function LessonView(props: {
  lesson: Lesson
  sections: Section[]
  shown: boolean
  latest: Map<string, { chose: string }>
  flaws: FlawItem[]
  progress: Progress
  onAnswer: (item: Answerable, optionId: string) => void
  onWriting: (w: SavedWriting) => Promise<void>
  release: string
  extras: Extras
}) {
  const { lesson } = props
  return (
    <article id={lesson.id} tabIndex={-1} hidden={!props.shown}>
      <h2>{lesson.title}</h2>
      <p className="note">
        {lesson.minutes} min · You will practice: {lesson.skill}
      </p>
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
      {props.sections.map((s) => (
        <div key={s.id} id={s.id} tabIndex={-1} className="part">
          {s.kind === 'text' && <Markdown skipHtml>{s.markdown}</Markdown>}
          {s.kind === 'quiz' && (
            <>
              <h2>Quiz</h2>
              {lesson.quiz.filter((q) => !q.retired).map((q) => (
                <Choice key={q.id} item={q} prompt={q.prompt} chosen={props.latest.get(q.id)?.chose} onAnswer={props.onAnswer} />
              ))}
            </>
          )}
          {s.kind === 'writing' &&
            lesson.writing.filter((t) => !t.retired).map((t) => (
              <Writing key={t.id} task={t} saved={latestWriting(props.progress, t)} onSave={props.onWriting} release={props.release} aiFeedback={props.extras.aiFeedback} aiFeedbackOwn={props.extras.aiFeedbackOwn} />
            ))}
          {s.kind === 'flaws' && (
            <>
              <h2>Spot the flaw</h2>
              {flawsFor(lesson, props.flaws).map((f) => (
                <Choice key={f.id} item={f} prompt={f.argument} chosen={props.latest.get(f.id)?.chose} onAnswer={props.onAnswer} />
              ))}
            </>
          )}
        </div>
      ))}
      <ReadInBookBox refs={lesson.read_in_book} />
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

/** The same text and the same ticks count as the same answer. */
const answerKey = (text: string, ticked: number[]) => JSON.stringify([text, [...ticked].sort((a, b) => a - b)])

export function Writing({ task, saved, onSave, release, aiFeedback, aiFeedbackOwn }: { task: WritingTask; saved?: SavedWriting; onSave: (w: SavedWriting) => Promise<void>; release: string; aiFeedback?: Extras['aiFeedback']; aiFeedbackOwn?: Extras['aiFeedbackOwn'] }) {
  // A saved answer is shown again after a reload, with its ticks and the model answer.
  const [text, setText] = useState(saved?.text ?? '')
  const [shown, setShown] = useState(saved !== undefined)
  const [ticked, setTicked] = useState<number[]>(saved?.ticked ?? [])
  // `answer` is the text the feedback was asked for, so feedback on an older draft is labelled.
  const [feedback, setFeedback] = useState<{ state: 'idle' | 'waiting' | 'done' | 'error'; text?: string; answer?: string }>({ state: 'idle' })
  // The answer loaded from storage when the page opened. Only this one is known to be saved;
  // a newer record in `saved` may still be waiting for storage to confirm it.
  const [loaded] = useState(saved)
  const [hintsShown, setHintsShown] = useState(0)
  // The answer last confirmed as saved, so the button can say "Saved" and not save it twice.
  const [save, setSave] = useState<{ state: 'idle' | 'saving' | 'saved' | 'error'; key?: string }>(
    saved ? { state: 'saved', key: answerKey(saved.text, saved.ticked) } : { state: 'idle' },
  )
  const key = answerKey(text, ticked)
  const isSaved = save.state === 'saved' && save.key === key
  const hints = task.hints ?? []
  // "My own problem" is a separate flow. It gets no onSave and nothing from the saved answer.
  const own = useOwnProblem(task, aiFeedbackOwn)
  if (own.active) {
    return (
      <section className="writing">
        <h2>Writing task</h2>
        <OwnSwitch own={own} />
        <OwnProblemView task={task} own={own} />
      </section>
    )
  }
  return (
    <section className="writing">
      <h2>Writing task</h2>
      {own.available && <OwnSwitch own={own} />}
      <Markdown skipHtml>{task.task}</Markdown>
      {loaded && key === answerKey(loaded.text, loaded.ticked) && (
        <p className="note">Your saved answer from {new Date(loaded.at).toLocaleString()}. Edit it and save again if you like.</p>
      )}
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
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={MAX_WRITING_CHARS} aria-label="Your answer" />
      {!shown && (
        <button type="button" disabled={text.trim() === ''} onClick={() => setShown(true)}>
          Compare with a model answer
        </button>
      )}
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
        </>
      )}
      <button
        type="button"
        disabled={isSaved || save.state === 'saving' || text.trim() === ''}
        onClick={() => {
          setSave({ state: 'saving' })
          onSave({ task: task.id, task_version: task.version, text, ticked: [...ticked].sort((a, b) => a - b), at: new Date().toISOString(), release }).then(
            () => setSave({ state: 'saved', key }),
            () => setSave({ state: 'error' }),
          )
        }}
      >
        {save.state === 'saving' ? 'Saving…' : isSaved ? 'Saved ✓' : save.state === 'error' ? 'Not saved. Try again' : 'Save my answer'}
      </button>
      {shown && (
        <>
          {aiFeedback && (
            <button
              type="button"
              disabled={feedback.state === 'waiting'}
              onClick={() => {
                const asked = text
                setFeedback({ state: 'waiting', answer: asked })
                aiFeedback(task, asked).then(
                  (t) => setFeedback({ state: 'done', text: t, answer: asked }),
                  (e: Error) => setFeedback({ state: 'error', text: e.message }),
                )
              }}
            >
              {feedback.state === 'waiting' ? 'Asking…' : 'Get AI feedback'}
            </button>
          )}
          {feedback.state === 'done' && (
            <div className="feedback">
              {feedback.answer !== text && <p className="note">This feedback is for an earlier version of your answer. Ask again to check the new one.</p>}
              {/* No images: an AI reply must not be able to load anything from another website. */}
              <Markdown skipHtml disallowedElements={['img']}>{feedback.text}</Markdown>
            </div>
          )}
          {feedback.state === 'error' && <p className="problem">AI feedback failed: {feedback.text}</p>}
        </>
      )}
    </section>
  )
}
