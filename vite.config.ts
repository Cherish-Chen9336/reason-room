/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Two builds from one codebase:
//   vite build                 → dist/          the public site (GitHub Pages)
//   vite build --mode private  → dist-private/  the private claude.ai page, one
//                                                self-contained HTML file
// Tests that click through a whole page (jsdom, a simulated browser) can take
// several seconds on a slow computer, so no test is cut off at the 5-second default.
// Only the test runner reads this; the two builds ignore it.
const test = { testTimeout: 30_000 }

export default defineConfig(({ mode }) =>
  mode === 'private'
    ? {
        test,
        plugins: [react(), viteSingleFile()],
        build: { outDir: 'dist-private', rollupOptions: { input: 'private.html' } },
      }
    : {
        test,
        plugins: [react()],
        // Relative asset paths, so the site works under any GitHub Pages folder name.
        base: './',
        build: { rollupOptions: { input: 'index.html' } },
      },
)
