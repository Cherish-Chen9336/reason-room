// Run at the end of `npm run build`. The public site (dist/) must not contain the listed texts of the
// private page (the practice partner and Import). This checks those texts only. And the private page must
// hold all of those texts, or this check could go blind (for example after a rename).

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** Texts that only the private page may contain. Each appears on screen, so a build keeps it. */
export const PRIVATE_MARKERS = [
  'Practice partner',
  'Claude plays',
  'Start the talk',
  'Import progress',
  'Add them',
  'Everything in this file is already here.',
]

function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesIn(path) : [path]
  })
}

/** The problems found, or an empty list when all is well. */
export function checkBuilds(publicDir: string, privateDir: string): string[] {
  const problems: string[] = []
  const publicFiles = filesIn(publicDir)
  if (publicFiles.length === 0) problems.push(`${publicDir} has no files`)
  for (const file of publicFiles) {
    const text = readFileSync(file, 'utf8')
    for (const marker of PRIVATE_MARKERS) if (text.includes(marker)) problems.push(`${file} contains "${marker}"`)
  }
  const privateText = filesIn(privateDir).map((f) => readFileSync(f, 'utf8')).join('\n')
  for (const marker of PRIVATE_MARKERS) if (!privateText.includes(marker)) problems.push(`${privateDir} is missing "${marker}", so this check can no longer see it`)
  return problems
}

if (process.argv[1] === import.meta.filename) {
  const root = join(import.meta.dirname, '..')
  const problems = checkBuilds(join(root, 'dist'), join(root, 'dist-private'))
  if (problems.length > 0) {
    console.error(problems.join('\n'))
    process.exit(1)
  }
  console.log('Public build check: none of the listed marker texts are in dist/, and all are in dist-private/.')
}
