// Reads content/ from disk and builds the content bundle.
// Used by scripts/build-content.ts and by the tests.

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import type { Registry } from '../src/content/validate.ts'
import { FORMAT_VERSION, type ContentBundle, type FlawItem, type Lesson, type Unit } from '../src/content/types.ts'

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/

const yamlFiles = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort() : []

/** Reads every content file. Throws with the file name when a file can't be parsed. */
export function loadContent(root: string): ContentBundle {
  const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
  const parseYaml = (path: string): unknown => {
    try {
      return parse(read(path))
    } catch (e) {
      throw new Error(`${path}: ${(e as Error).message}`)
    }
  }

  const units = (parseYaml(join(root, 'units.yaml')) as Unit[]) ?? []

  const exerciseDir = join(root, 'exercises')
  const exercises = new Map<string, { quiz?: Lesson['quiz']; writing?: Lesson['writing'] }>()
  for (const file of yamlFiles(exerciseDir)) {
    const data = parseYaml(join(exerciseDir, file)) as { lesson: string; quiz?: Lesson['quiz']; writing?: Lesson['writing'] }
    if (!data?.lesson) throw new Error(`${file}: missing "lesson:"`)
    if (exercises.has(data.lesson)) throw new Error(`${file}: a second exercise file for lesson ${data.lesson}`)
    exercises.set(data.lesson, data)
  }

  const lessonDir = join(root, 'lessons')
  const lessons: Lesson[] = []
  for (const file of readdirSync(lessonDir).filter((f) => f.endsWith('.md')).sort()) {
    const text = read(join(lessonDir, file))
    const m = FRONT_MATTER.exec(text)
    if (!m) throw new Error(`${file}: must start with a --- header ---`)
    let header: Omit<Lesson, 'body' | 'quiz' | 'writing' | 'key_terms'> & { key_terms?: Lesson['key_terms'] }
    try {
      header = parse(m[1])
    } catch (e) {
      throw new Error(`${file}: ${(e as Error).message}`)
    }
    const ex = exercises.get(header.id)
    exercises.delete(header.id)
    lessons.push({ key_terms: [], ...header, body: m[2].trim(), quiz: ex?.quiz ?? [], writing: ex?.writing ?? [] })
  }
  for (const orphan of exercises.keys()) throw new Error(`exercises for lesson ${orphan}, which has no lesson file`)

  const flawDir = join(root, 'flaws')
  const flaws: FlawItem[] = yamlFiles(flawDir).flatMap((f) => (parseYaml(join(flawDir, f)) as FlawItem[]) ?? [])

  const body = { format_version: FORMAT_VERSION, units, lessons, flaws }
  const hash = createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 8)
  return { format_version: FORMAT_VERSION, content_release: hash, units, lessons, flaws }
}

export function loadRegistry(root: string): Registry {
  const path = join(root, 'id-registry.json')
  const raw = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Partial<Registry>) : {}
  return { ids: raw.ids ?? [], versions: raw.versions ?? {}, retired: raw.retired ?? [] }
}
