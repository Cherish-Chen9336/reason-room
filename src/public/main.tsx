import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { ContentBundle } from '../content/types.ts'
import content from '../generated/content.json'
import { browserStore } from '../progress/store.ts'
import { App } from '../ui/App.tsx'
import '../ui/base.css'

const store = browserStore()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App bundle={content as ContentBundle} store={store} />
  </StrictMode>,
)
