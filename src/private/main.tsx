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
import { claudeStore, withBrowserCatchUp } from './claude-store.ts'
import { capability, describeError } from './claude.ts'
import { feedbackPrompt, looksLikeFeedback, ownProblemPrompt } from './feedback.ts'
import { makePartnerAsk } from './partner-ai.ts'
import { PARTNER_LABEL, PARTNER_SCREEN_ID } from './partner-situations.ts'
import { ImportTool } from './ImportView.tsx'
import { PartnerScreen } from './PartnerView.tsx'

const root = createRoot(document.getElementById('root')!)
root.render(<p className="note">Connecting to claude.ai…</p>)

async function start() {
  const [db, user, sample, downloads] = await Promise.all([capability('db'), capability('user'), capability('sample'), capability('downloads')])
  const userId = user ? await user.id().catch(() => null) : null

  let store: ProgressStore
  if (db && user && userId) store = withBrowserCatchUp(claudeStore(db, userId), browserStore(), () => user.isOwner())
  else {
    // claude.ai storage didn't connect (outside claude.ai, signed out, or a
    // passing failure). Still usable, but say so plainly: answers saved now
    // stay in this browser and won't appear in the private storage later.
    store = browserStore(undefined, {
      where: 'this browser only',
      warning: 'Private claude.ai storage did not connect, so answers are saved only in this browser for now. Reload the page to try again.',
    })
  }

  const extras: Extras = {}
  if (sample) {
    extras.aiFeedback = async (task, answer) => {
      try {
        const r = await sample(feedbackPrompt(task, answer), { modelTier: 'default', cache: false })
        if (!looksLikeFeedback(r.text)) throw new Error('The AI reply was not in the expected form. Please try again.')
        return r.text
      } catch (e) {
        throw new Error(describeError(e))
      }
    }
  }
  if (sample) {
    // Her own problem: sent to Claude for this one reply, and kept nowhere.
    extras.aiFeedbackOwn = async (checklist, context, answer) => {
      try {
        const r = await sample(ownProblemPrompt(checklist, context, answer), { modelTier: 'default', cache: false })
        if (!looksLikeFeedback(r.text)) throw new Error('The AI reply was not in the expected form. Please try again.')
        return r.text
      } catch (e) {
        throw new Error(describeError(e))
      }
    }
  }
  if (sample) {
    // The practice partner: an extra screen, only when the page can ask the AI. Its talk is kept nowhere.
    const deps = makePartnerAsk(sample)
    extras.extraScreen = { id: PARTNER_SCREEN_ID, label: PARTNER_LABEL, render: () => <PartnerScreen deps={deps} /> }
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

  // Import needs no AI and no download: it only reads a file the learner picks.
  extras.importTool = (api) => <ImportTool progress={api.progress} add={api.add} />

  root.render(
    <StrictMode>
      <App bundle={content as ContentBundle} store={store} extras={extras} />
    </StrictMode>,
  )
}

void start()
