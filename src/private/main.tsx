// The private claude.ai page. Same screens and content as the public site,
// plus private storage, AI feedback, and export. Built into one
// self-contained HTML file (npm run build → dist-private/private.html).

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { ContentBundle } from '../content/types.ts'
import content from '../generated/content.json'
import { progressReport } from '../progress/report.ts'
import { browserStore, type ProgressStore } from '../progress/store.ts'
import { App, type Extras } from '../ui/App.tsx'
import '../ui/base.css'
import { claudeStore } from './claude-store.ts'
import { capability, describeError } from './claude.ts'
import { feedbackPrompt } from './feedback.ts'

const root = createRoot(document.getElementById('root')!)
root.render(<p className="note">Connecting to claude.ai…</p>)

async function start() {
  const [db, user, sample, downloads] = await Promise.all([capability('db'), capability('user'), capability('sample'), capability('downloads')])
  const userId = user ? await user.id().catch(() => null) : null

  let store: ProgressStore
  if (db && userId) store = claudeStore(db, userId)
  else {
    // Outside claude.ai (or signed out): still usable, saved only in this browser.
    store = browserStore()
  }

  const extras: Extras = {}
  if (sample) {
    extras.aiFeedback = async (task, answer) => {
      try {
        const r = await sample(feedbackPrompt(task, answer), { modelTier: 'default', cache: false })
        return r.text
      } catch (e) {
        throw new Error(describeError(e))
      }
    }
  }
  if (downloads) {
    extras.exportProgress = async (p) => {
      try {
        await downloads.save({ filename: `reason-room-progress-${new Date().toISOString().slice(0, 10)}.md`, data: progressReport(p, content as ContentBundle) })
      } catch (e) {
        throw new Error(describeError(e))
      }
    }
  }

  root.render(
    <StrictMode>
      <App bundle={content as ContentBundle} store={store} extras={extras} />
    </StrictMode>,
  )
}

void start()
