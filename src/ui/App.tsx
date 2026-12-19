// The bare-bones screens shared by both apps (step 1b: proves the content
// contract works; the real design comes in step 4).

import { useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import { Choice } from './Choice.tsx'
import { OwnProblemView, OwnSwitch } from './OwnProblem.tsx'
import { useOwnProblem, type AskOwn } from './own-problem-state.ts'
import { ReadInBookBox } from './ReadInBook.tsx'
import { REVIEW_ID, ReviewView } from './Review.tsx'
import type { Answerable, ContentBundle, FlawItem, Lesson, WritingTask } from '../content/types.ts'
import { earlierAnswerTimes, earlierWritings, EARLIER_NOTE } from '../progress/earlier.ts'
import { indexItems, latestCurrent, latestWriting, MAX_WRITING_CHARS, recordAnswer, type Progress, type SavedWriting } from '../progress/model.ts'
import { dueNow, nextDueDay, reviewStates } from '../progress/review.ts'
import { toProgress, type NewRecords, type ProgressStore } from '../progress/store.ts'
import { firstTry, firstTryLine } from './first-try.ts'
import { progressReducer, startState } from './progress-state.ts'
import { flawsFor, lessonSections, pages, REVIEW_LABELS, type Page, type Section } from './toc.ts'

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
  /**
   * Private page only: a tool for loading an exported progress file back in. It gets the progress and a way to
   * add records. These records show in the app only after the store confirms them, so a failed save can be tried again.
   */
  importTool?: (api: { progress: Progress; add: (records: NewRecords) => Promise<void> }) => ReactNode
}

/** The time of an answer. */
const currentTime = () => new Date()

type Status = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string }

export function App({ bundle, store, extras = {} }: { bundle: ContentBundle; store: ProgressStore; extras?: Extras }) {
  const [{ progress }, dispatch] = useReducer(progressReducer, undefined, startState)
  const [status, setStatus] = useState<Status>({ kind: 'loading' })
  const [saveProblem, setSaveProblem] = useState<string | null>(null)
  const [unreadable, setUnreadable] = useState(0)
  // "Today" for the daily review. Refreshed when the page is shown again, so a tab left open overnight is right.
  const [now, setNow] = useState(() => new Date())
  const items = useMemo(() => indexItems(bundle), [bundle])
  const lessons = useMemo(
    () => bundle.units.flatMap((u) => u.lessons.map((id) => bundle.lessons.find((l) => l.id === id)!)).filter((l) => !l.retired),
    [bundle],
  )
  const sectionsOf = useMemo(() => new Map(lessons.map((l) => [l.id, lessonSections(l, bundle.flaws)])), [lessons, bundle])
  // Where to open: a link's #id (a lesson, or a part of one) first, then the place last remembered. An id that
  // is not on this page is ignored, so an old or mistyped link opens the first lesson and nothing breaks.
  const extra = usableExtra(extras.extraScreen, lessons, sectionsOf)
  // One resolver for the first opening and for live links, built from the screens actually drawn here.
  const pageOfId = (id: string): string | undefined =>
    id === REVIEW_ID || id === extra?.id
      ? id
      : (lessons.find((l) => l.id === id)?.id ?? lessons.find((l) => sectionsOf.get(l.id)?.some((s) => s.id === id))?.id)
  const [opening] = useState(() => {
    const id = readHash()
    return id !== undefined && pageOfId(id) !== undefined ? id : undefined
  })
  const [place, setPlace] = useState<string | null>(() => (opening === undefined ? readPlace() : (pageOfId(opening) ?? null)))
  const [scrollTo, setScrollTo] = useState<{ id: string } | null>(opening === undefined ? null : { id: opening })
  /** The lesson each live question or flaw item belongs to. */
  const lessonOfItem = useMemo(() => {
    const m = new Map<string, string>()
    for (const l of lessons) {
      for (const q of l.quiz) m.set(q.id, l.id)
      for (const f of flawsFor(l, bundle.flaws)) m.set(f.id, l.id)
    }
    return m
  }, [lessons, bundle])

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'hidden') setNow(new Date())
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])

  useEffect(() => {
    // A load that finishes after its store was replaced (or the page closed) is ignored. A later load
    // of the current store is merged into what the page already shows, never put in its place, so an
    // answer given while it was slow is not lost. A late failure does not replace a page that is ready.
    let current = true
    store.load().then(
      (r) => {
        if (!current) return
        dispatch({ type: 'load', progress: r.progress })
        setUnreadable(r.rejected)
        if (r.problem) setSaveProblem(r.problem)
        setStatus({ kind: 'ready' })
      },
      (e: Error) => {
        if (current) setStatus((s) => (s.kind === 'ready' ? s : { kind: 'error', message: e.message }))
      },
    )
    return () => {
      current = false
    }
  }, [store])

  // After a screen change has been drawn, bring the chosen lesson or section
  // into view and move keyboard focus to it, so the place is never lost.
  useEffect(() => {
    if (!scrollTo) return
    const target = document.getElementById(scrollTo.id)
    if (!target) return
    target.scrollIntoView({ block: 'start' })
    target.focus({ preventScroll: true })
  }, [scrollTo, status.kind])

  useEffect(() => {
    // Remember where the link led before taking it off the address. If it cannot be remembered, keep it for reload.
    if (opening === undefined) return
    const page = pageOfId(opening)
    if (page !== undefined && rememberPlace(page)) clearHash()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opening])

  // The address changes by hand (a link pasted into the open page): follow it if it names a screen here.
  useEffect(() => {
    const follow = () => {
      const id = readHash()
      if (id === undefined) return
      const page = pageOfId(id)
      if (page === undefined) return
      setPlace(page)
      if (rememberPlace(page)) clearHash() // a reload then returns to the remembered place, not the pasted one
      setScrollTo({ id })
    }
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  })

  /** Shows new records at once, and resolves only when the store confirms they are saved. */
  const add = (records: NewRecords): Promise<void> => {
    dispatch({ type: 'show', records: toProgress(records) })
    return store.add(records).then(
      () => {
        dispatch({ type: 'flush' }) // the store saves every record still waiting, with this one
        setSaveProblem(null)
      },
      (e: Error) => {
        setSaveProblem(e.message)
        throw e
      },
    )
  }

  /** Like `add`, but the records show in the app only after the store confirms them. */
  const addConfirmed = (records: NewRecords): Promise<void> =>
    store.add(records).then(
      () => {
        dispatch({ type: 'show', records: toProgress(records) })
        dispatch({ type: 'flush' })
        setSaveProblem(null)
      },
      (e: Error) => {
        dispatch({ type: 'wait', records: toProgress(records) })
        setSaveProblem(e.message)
        throw e
      },
    )

  const answer = (item: Answerable, optionId: string) => {
    const at = currentTime()
    setNow(at) // the new answer is never "in the future" for the review
    add({ answers: [recordAnswer(item, optionId, bundle.content_release, at)] }).catch(() => {}) // shown in the header
  }

  const saveWriting = (w: SavedWriting) => add({ writing: [w] })

  // Worked out once per change of progress, items or time, and not on every draw.
  const states = useMemo(
    () => new Map([...reviewStates(progress, items, now)].filter(([id]) => lessonOfItem.has(id))), // only questions still in the course
    [progress, items, now, lessonOfItem],
  )
  const due = useMemo(() => dueNow(states, now), [states, now])
  const earlierQuestions = useMemo(() => earlierAnswerTimes(progress, items), [progress, items])
  const earlierTasks = useMemo(() => earlierWritings(progress, lessons.flatMap((l) => l.writing)), [progress, lessons])

  if (status.kind === 'loading') return <p className="note">Loading your progress…</p>
  if (status.kind === 'error') return <p className="problem">Couldn't load your progress: {status.message}</p>

  const latest = latestCurrent(progress, items)
  const review: Page = { id: REVIEW_ID, label: due.length > 0 ? `Daily review (${due.length} ready)` : 'Daily review' }
  const screens = pages(lessons, extra, review)
  const index = Math.max(0, screens.findIndex((p) => p.id === place))
  const current: Page | undefined = screens[index]
  const openLessonFor = (item: string) => {
    const lesson = lessonOfItem.get(item)
    if (!lesson) return
    const kind = bundle.flaws.some((f) => f.id === item) ? 'flaws' : 'quiz'
    go(lesson, sectionsOf.get(lesson)?.find((s) => s.kind === kind)?.id)
  }
  /** Shows a screen, then brings it (or one of its sections) into view. */
  const go = (pageId: string, sectionId?: string) => {
    setPlace(pageId)
    if (rememberPlace(pageId)) clearHash() // a kept link must not override this newer move on reload
    setScrollTo({ id: sectionId ?? pageId })
  }

  return (
    <div className="layout">
    <Contents lessons={lessons} sectionsOf={sectionsOf} review={review} extra={extra} current={current} onGo={go} />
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
        {due.length > 0 && current?.id !== REVIEW_ID && (
          <button type="button" onClick={() => go(REVIEW_ID)}>
            Daily review: {due.length} ready
          </button>
        )}
        {extras.exportProgress && (
          <button type="button" onClick={() => extras.exportProgress!(progress).catch((e: Error) => setSaveProblem(e.message))}>
            Export my progress
          </button>
        )}
        {extras.importTool?.({ progress, add: addConfirmed })}
      </header>
      {/* Every lesson stays mounted and only the current one is shown, so a
          half-written answer or open feedback survives moving around. */}
      {lessons.map((lesson) => (
        <LessonView key={lesson.id} lesson={lesson} sections={sectionsOf.get(lesson.id)!} shown={current?.id === lesson.id} latest={latest} flaws={bundle.flaws} earlierQuestions={earlierQuestions} earlierTasks={earlierTasks} progress={progress} items={items} onAnswer={answer} onWriting={saveWriting} release={bundle.content_release} extras={extras} />
      ))}
      <article id={REVIEW_ID} tabIndex={-1} hidden={current?.id !== REVIEW_ID}>
        <h2>Daily review</h2>
        <ReviewView
          shown={current?.id === REVIEW_ID}
          items={items}
          states={states}
          due={due}
          nextDay={nextDueDay(states, now)}
          now={now}
          lessonOf={(id) => lessonOfItem.get(id) ?? ''}
          onAnswer={answer}
          onOpenLesson={openLessonFor}
        />
      </article>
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
  taken.add(REVIEW_ID)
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

/** The id after the "#" in the address, if there is one. Works under any folder name (GitHub Pages uses /reason-room/). */
function readHash(): string | undefined {
  try {
    const raw = window.location.hash.slice(1)
    return raw === '' ? undefined : decodeURIComponent(raw)
  } catch {
    return undefined
  }
}

/** Takes the "#id" off the address once the page has opened there, so a later reload goes back to the remembered place. */
function clearHash() {
  try {
    if (window.location.hash === '') return // nothing to take off
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  } catch {
    // The address stays as it is; the page still works.
  }
}

function rememberPlace(id: string): boolean {
  try {
    localStorage.setItem(PLACE_KEY, id)
    return true
  } catch {
    return false // Not remembered; the page still works.
  }
}

function Contents(props: {
  lessons: Lesson[]
  sectionsOf: Map<string, Section[]>
  review: Page
  extra?: Page
  current?: Page
  onGo: (pageId: string, sectionId?: string) => void
}) {
  const { lessons, sectionsOf, review, extra, current, onGo } = props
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
        <li key={review.id} className={current?.id === review.id ? 'open' : undefined}>
          <button type="button" className="toc-link" aria-current={current?.id === review.id ? 'page' : undefined} onClick={() => onGo(review.id)}>
            {review.label}
          </button>
        </li>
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
  earlierQuestions: Map<string, string>
  earlierTasks: Map<string, SavedWriting>
  items: Map<string, Answerable>
  onAnswer: (item: Answerable, optionId: string) => void
  onWriting: (w: SavedWriting) => Promise<void>
  release: string
  extras: Extras
}) {
  const { lesson } = props
  const isReview = lesson.kind === 'review'
  const liveTasks = lesson.writing.filter((t) => !t.retired)
  const mixed = flawsFor(lesson, props.flaws)
  // The final review only: how many mixed arguments were right on the first try, once all have a current answer.
  const first = isReview ? firstTry(props.progress, props.items, mixed.map((f) => f.id)) : undefined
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
                <Choice key={q.id} item={q} prompt={q.prompt} chosen={props.latest.get(q.id)?.chose} earlierAt={props.earlierQuestions.get(q.id)} seed={q.id} onAnswer={props.onAnswer} />
              ))}
            </>
          )}
          {s.kind === 'writing' &&
            liveTasks.map((t, i) => (
              <Writing key={t.id} heading={isReview && liveTasks.length > 1 ? `Writing task ${i + 1} of ${liveTasks.length}` : undefined} task={t} saved={latestWriting(props.progress, t)} earlier={props.earlierTasks.get(t.id)} onSave={props.onWriting} release={props.release} aiFeedback={props.extras.aiFeedback} aiFeedbackOwn={props.extras.aiFeedbackOwn} />
            ))}
          {s.kind === 'flaws' && (
            <>
              <h2>{isReview ? REVIEW_LABELS.flaws : 'Spot the flaw'}</h2>
              {mixed.map((f) => (
                <Choice key={f.id} item={f} prompt={f.argument} chosen={props.latest.get(f.id)?.chose} earlierAt={props.earlierQuestions.get(f.id)} seed={f.id} onAnswer={props.onAnswer} />
              ))}
              {first && <p className="note first-try" role="status">{firstTryLine(first)}</p>}
            </>
          )}
        </div>
      ))}
      <ReadInBookBox refs={lesson.read_in_book} />
    </article>
  )
}

/** The same text and the same ticks count as the same answer. */
const answerKey = (text: string, ticked: number[]) => JSON.stringify([text, [...ticked].sort((a, b) => a - b)])

export function Writing({ task, saved, earlier, onSave, release, aiFeedback, aiFeedbackOwn, heading = 'Writing task' }: { heading?: string; task: WritingTask; saved?: SavedWriting; earlier?: SavedWriting; onSave: (w: SavedWriting) => Promise<void>; release: string; aiFeedback?: Extras['aiFeedback']; aiFeedbackOwn?: Extras['aiFeedbackOwn'] }) {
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
        <h2>{heading}</h2>
        <OwnSwitch own={own} />
        <OwnProblemView task={task} own={own} />
      </section>
    )
  }
  return (
    <section className="writing">
      <h2>{heading}</h2>
      {own.available && <OwnSwitch own={own} />}
      <Markdown skipHtml>{task.task}</Markdown>
      {earlier && !saved && (
        <>
          <p className="note">{EARLIER_NOTE(earlier.at, 'task')}</p>
          <details>
            <summary>Your earlier answer</summary>
            <p className="pre-line">{earlier.text}</p>
          </details>
        </>
      )}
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
              {/* No images or links: an AI reply must not be able to send the answer to another website. */}
              <Markdown skipHtml disallowedElements={['img', 'a']} unwrapDisallowed>{feedback.text}</Markdown>
            </div>
          )}
          {feedback.state === 'error' && <p className="problem">AI feedback failed: {feedback.text}</p>}
        </>
      )}
    </section>
  )
}
