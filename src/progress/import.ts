// Import: what a progress file would add. Pure functions; the screen only shows the result.

import { mergeProgress, subtractProgress, type Progress } from './model.ts'

/** The records in the file that are not here yet (nothing is replaced or removed). */
export const missingFrom = (file: Progress, have: Progress): Progress => subtractProgress(mergeProgress(file), have)

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "12 answers and 3 writing answers" */
export function countsText(p: Progress): string {
  const parts = []
  if (p.answers.length > 0) parts.push(plural(p.answers.length, 'answer', 'answers'))
  if (p.writing.length > 0) parts.push(plural(p.writing.length, 'writing answer', 'writing answers'))
  return parts.join(' and ')
}

export const skippedText = (n: number) => (n === 1 ? '1 record could not be read and was left out.' : `${n} records could not be read and were left out.`)

/** "This file has 12 answers and 3 writing answers that are not here yet." */
export const previewText = (missing: Progress) =>
  `This file has ${countsText(missing)} that ${missing.answers.length + missing.writing.length === 1 ? 'is' : 'are'} not here yet.`
