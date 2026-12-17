// The daily review screen: rounds of up to 10 earlier questions that are ready.
// The schedule is in progress/review.ts. This file only draws it. The round lives
// in this open page only; the answers are saved like any other answer.

import { useEffect, useRef, useState } from 'react'
import type { Answerable } from '../content/types.ts'
import { comesBack, pickRound, type ReviewState } from '../progress/review.ts'
import { Choice } from './Choice.tsx'
import { dayKey, reviewSeed } from './option-order.ts'

export const REVIEW_ID = 'daily-review'

interface Round {
  /** Counts rounds, so each question is a fresh Choice. */
  serial: number
  ids: string[]
  /** The local day the round started, for the order of the options. */
  day: string
  index: number
  right: number
  answered: boolean
  done: boolean
}

export interface ReviewProps {
  /** True while this screen is the one on show. Focus moves only then. */
  shown: boolean
  items: Map<string, Answerable>
  states: Map<string, ReviewState>
  due: ReviewState[]
  nextDay: Date | null
  now: Date
  lessonOf: (item: string) => string
  onAnswer: (item: Answerable, optionId: string) => void
  onOpenLesson: (item: string) => void
}

const promptOf = (item: Answerable) => ('prompt' in item ? item.prompt : item.argument)

export function ReviewView(props: ReviewProps) {
  const { items, states, due, nextDay, now } = props
  const [round, setRound] = useState<Round | null>(null)
  const [serial, setSerial] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const result = useRef<HTMLParagraphElement>(null)
  const lastStep = useRef('')

  // After starting a round or moving on, focus the question heading. After the last question, focus the result.
  // Nothing takes focus when the screen is not on show, or on the first draw.
  const step = round ? `${round.serial}-${round.index}-${round.done}` : ''
  useEffect(() => {
    if (step === lastStep.current) return
    lastStep.current = step
    if (!round || !props.shown) return
    ;(round.done ? result : heading).current?.focus()
  })

  const start = () => {
    setSerial(serial + 1)
    setRound({ serial: serial + 1, ids: pickRound(due, props.lessonOf), day: dayKey(now), index: 0, right: 0, answered: false, done: false })
  }

  const idle = () => {
    if (states.size === 0) return <p>Answer some questions in the lessons first. They come back here after 1, 3, 7 and 21 days.</p>
    if (due.length > 0) return <p>{due.length === 1 ? '1 question is ready.' : `${due.length} questions are ready.`}</p>
    if (nextDay === null) return <p>You have finished reviewing every question you answered.</p>
    return <p>Nothing is ready today. The next question comes back on {nextDay.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.</p>
  }

  if (round === null || round.done) {
    return (
      <div className="review">
        {round && <p role="status" tabIndex={-1} ref={result}>You got {round.right} of {round.ids.length} right.</p>}
        {round && due.length > 0 ? <p>{due.length === 1 ? '1 more is ready.' : `${due.length} more are ready.`}</p> : idle()}
        {due.length > 0 && (
          <button type="button" onClick={start}>
            {round ? 'Start another round' : 'Start review'}
          </button>
        )}
        {!round && due.length > 0 && <p className="note">A round has up to 10 questions, one at a time.</p>}
      </div>
    )
  }

  const id = round.ids[round.index]
  const item = items.get(id)!
  const last = round.index === round.ids.length - 1
  return (
    <div className="review">
      <h3 ref={heading} tabIndex={-1}>
        Question {round.index + 1} of {round.ids.length}
      </h3>
      <Choice
        key={`${round.serial}-${round.index}-${id}`}
        item={item}
        prompt={promptOf(item)}
        oneTry
        seed={reviewSeed(id, round.day, round.serial)}
        onAnswer={(it, optionId) => {
          props.onAnswer(it, optionId)
          const correct = it.options.find((o) => o.id === optionId)?.correct === true
          setRound((r) => (r ? { ...r, answered: true, right: r.right + (correct ? 1 : 0) } : r))
        }}
      />
      {round.answered && (
        <>
          <p role="status">{comesBack(states.get(id), now)}</p>
          <button type="button" onClick={() => setRound({ ...round, index: round.index + 1, answered: false, done: last })}>
            {last ? 'Finish' : 'Next question'}
          </button>
          <button type="button" onClick={() => props.onOpenLesson(id)}>
            Open the lesson
          </button>
        </>
      )}
    </div>
  )
}
