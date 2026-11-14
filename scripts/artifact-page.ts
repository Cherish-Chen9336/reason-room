// Turns dist-private/private.html (a full HTML document) into the page file
// claude.ai expects: no <!doctype>, <html>, <head>, or <body> of its own,
// because claude.ai wraps the page in its own skeleton when it is published.
// Output: dist-private/reason-room-practice.html

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(import.meta.dirname, '..', 'dist-private')
const html = readFileSync(join(dir, 'private.html'), 'utf8')

const headStart = html.indexOf('<head>')
const headEnd = html.lastIndexOf('</head>')
const bodyStart = html.indexOf('<body>', headEnd)
const bodyEnd = html.lastIndexOf('</body>')
if ([headStart, headEnd, bodyStart, bodyEnd].includes(-1)) throw new Error('private.html: unexpected shape')

const head = html
  .slice(headStart + '<head>'.length, headEnd)
  // claude.ai supplies the charset and viewport meta tags itself.
  .replace(/<meta charset="UTF-8"\s*\/?>/i, '')
  .replace(/<meta name="viewport"[^>]*>/i, '')
  .trim()

const title = /<title>[\s\S]*?<\/title>/.exec(head)?.[0]
if (!title) throw new Error('private.html: no <title>')
const rest = head.replace(title, '').trim()
const body = html.slice(bodyStart + '<body>'.length, bodyEnd).trim()

// Title first (claude.ai reads it from the first 8 KB). The side-gutter promise
// is kept by base.css (main uses max(16px, env(safe-area-inset-*))).
// Libraries write U+FFFD (the "unknown character" sign) literally in their code.
// claude.ai refuses that character in a page, so write it as the JS escape \uFFFD,
// which means the same thing inside JS strings, regexes, and templates.
const script = (text: string) => text.replace(/\uFFFD/g, '\\uFFFD')

const page = `${title}\n<meta name="claude:viewport-fit-sides" content="cover">\n${script(rest)}\n${body}\n`
writeFileSync(join(dir, 'reason-room-practice.html'), page)
console.log(`artifact page: ${(page.length / 1024).toFixed(0)} KB`)
