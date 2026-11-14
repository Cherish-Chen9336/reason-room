// Checks content/ and writes src/generated/content.json.
//   npm run content                 check and build
//   npm run content -- --register   also record every current ID as released
//                                   (run when publishing; released IDs can never be deleted)

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { allIds, validate } from '../src/content/validate.ts'
import { loadContent, loadRegistry } from './content-lib.ts'

const root = join(import.meta.dirname, '..', 'content')

let bundle
try {
  bundle = loadContent(root)
} catch (e) {
  console.error(`content error: ${(e as Error).message}`)
  process.exit(1)
}

const registry = loadRegistry(root)
const errors = validate(bundle, { registry })
if (errors.length > 0) {
  console.error(`content has ${errors.length} problem(s):`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}

const out = join(import.meta.dirname, '..', 'src', 'generated')
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'content.json'), JSON.stringify(bundle, null, 1) + '\n')

if (process.argv.includes('--register')) {
  const ids = [...new Set([...registry, ...allIds(bundle)])].sort()
  writeFileSync(join(root, 'id-registry.json'), JSON.stringify({ ids }, null, 1) + '\n')
  console.log(`registered ${ids.length} IDs`)
}

console.log(`content OK: ${bundle.lessons.length} lesson(s), ${bundle.flaws.length} flaw item(s), release ${bundle.content_release}`)
