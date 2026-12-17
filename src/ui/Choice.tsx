// One multiple-choice question: used in the lessons and in the daily review.

import { useId, useMemo, useState } from 'react'
import Markdown from 'react-markdown'
import type { Answerable } from '../content/types.ts'
import { EARLIER_NOTE } from '../progress/earlier.ts'
import { orderOptions } from './option-order.ts'

export interface ChoiceProps {
  item: Answerable
  prompt: string
  /** The option chosen before. Left out in the daily review. */
  chosen?: string
  onAnswer: (item: Answerable, optionId: string) => void
  /** When the learner answered an earlier version of this question (and not this one). */
  earlierAt?: string
  /** Decides the order the options are shown in. The same seed always gives the same order. */
  seed: string
  /** The daily review gives one try: no "Try again". */
  oneTry?: boolean
}

export function Choice({ item, prompt, chosen, onAnswer, earlierAt, seed, oneTry }: ChoiceProps) {
  const [picked, setPicked] = useState<string | undefined>(chosen)
  // The same question can be on the page twice (lesson and review), so each gets its own radio group.
  const group = useId()
  const options = useMemo(() => orderOptions(item.options, seed), [item, seed])
  return (
    <fieldset className="choice">
      <legend>
        <Markdown skipHtml>{prompt}</Markdown>
      </legend>
      {earlierAt && picked === undefined && <p className="note">{EARLIER_NOTE(earlierAt, 'question')}</p>}
      {options.map((o) => {
        const revealed = picked !== undefined
        return (
          <div key={o.id} className={revealed ? (o.correct ? 'opt right' : o.id === picked ? 'opt wrong' : 'opt') : 'opt'}>
            <label>
              <input
                type="radio"
                name={group}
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
      {picked !== undefined && !oneTry && (
        <button type="button" onClick={() => setPicked(undefined)}>
          Try again
        </button>
      )}
    </fieldset>
  )
}
