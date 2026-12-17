import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkBuilds, PRIVATE_MARKERS } from './check-public.ts'

let dir: string
let pub: string
let priv: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'check-public-'))
  pub = join(dir, 'dist')
  priv = join(dir, 'dist-private')
  mkdirSync(join(pub, 'assets'), { recursive: true })
  mkdirSync(priv)
  writeFileSync(join(pub, 'index.html'), '<p>Reason Room</p>')
  writeFileSync(join(pub, 'assets', 'app.js'), 'console.log("Daily review")')
  writeFileSync(join(priv, 'private.html'), `<p>${PRIVATE_MARKERS.join(' | ')}</p>`)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('the public build check', () => {
  it('passes when dist/ has no marker and dist-private/ has all of them', () => {
    expect(checkBuilds(pub, priv)).toEqual([])
  })

  it('fails when a marker is in dist/, in any file, however deep', () => {
    for (const marker of PRIVATE_MARKERS) {
      writeFileSync(join(pub, 'assets', 'app.js'), `x;"${marker}";y`)
      const problems = checkBuilds(pub, priv)
      expect(problems, marker).toHaveLength(1)
      expect(problems[0]).toContain(marker)
      expect(problems[0]).toContain('app.js')
    }
  })

  it('fails when a marker is missing from dist-private/, so the check cannot go blind', () => {
    for (const marker of PRIVATE_MARKERS) {
      writeFileSync(join(priv, 'private.html'), PRIVATE_MARKERS.filter((m) => m !== marker).join(' | '))
      const problems = checkBuilds(pub, priv)
      expect(problems, marker).toHaveLength(1)
      expect(problems[0]).toContain(`missing "${marker}"`)
    }
  })

  it('fails when dist/ is empty', () => {
    rmSync(pub, { recursive: true })
    mkdirSync(pub)
    expect(checkBuilds(pub, priv).join()).toContain('no files')
  })
})
