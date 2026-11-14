/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Two builds from one codebase:
//   vite build                 → dist/          the public site (GitHub Pages)
//   vite build --mode private  → dist-private/  the private claude.ai page, one
//                                                self-contained HTML file
export default defineConfig(({ mode }) =>
  mode === 'private'
    ? {
        plugins: [react(), viteSingleFile()],
        build: { outDir: 'dist-private', rollupOptions: { input: 'private.html' } },
      }
    : {
        plugins: [react()],
        // Relative asset paths, so the site works under any GitHub Pages folder name.
        base: './',
        build: { rollupOptions: { input: 'index.html' } },
      },
)
