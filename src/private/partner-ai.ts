// Asks Claude for the practice partner (private page only). It builds the prompt, makes
// one `sample` call with one string, and checks the reply before anything is shown.
// A failed call is reported as text. Nothing here retries by itself.

import { describeError, type Sample } from './claude.ts'
import { looksLikeFeedback } from './feedback.ts'
import { partnerFeedbackPrompt, partnerPrompt } from './partner-prompts.ts'
import type { AskFeedback, AskPartner } from './partner-state.ts'

export const PARTNER_REPLY_MAX = 700
export const PARTNER_FEEDBACK_MAX = 2500

type Reply = { text: string; truncated?: boolean }

/** Throws a plain message unless the reply is safe to show. */
export function checkReply(r: Reply, opts: { max: number; feedback: boolean }): string {
  if (typeof r?.text !== 'string' || r.text.trim() === '') throw new Error('The AI reply was empty. Please try again.')
  if (r.truncated) throw new Error('The AI reply was cut off. Please try again.')
  if (r.text.length > opts.max) throw new Error('The AI reply was too long. Please try again.')
  if (opts.feedback && !looksLikeFeedback(r.text)) throw new Error('The AI reply was not in the expected form. Please try again.')
  return opts.feedback ? r.text : r.text.trim()
}

export function makePartnerAsk(sample: Sample): { askPartner: AskPartner; askFeedback: AskFeedback } {
  const call = async (input: string, opts: { max: number; feedback: boolean }) => {
    try {
      return checkReply(await sample(input, { modelTier: 'default', cache: false }), opts)
    } catch (e) {
      throw new Error(describeError(e))
    }
  }
  return {
    askPartner: (req) => call(partnerPrompt(req), { max: PARTNER_REPLY_MAX, feedback: false }),
    askFeedback: (req) => call(partnerFeedbackPrompt(req), { max: PARTNER_FEEDBACK_MAX, feedback: true }),
  }
}
