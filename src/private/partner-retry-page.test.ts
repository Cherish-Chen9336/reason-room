// @vitest-environment jsdom
//
// After a failed partner call, "Your text is still in the box." shows only while the box has
// text, and "Try again" is closed while the box is empty. Real private page, in jsdom.

import { waitFor, within } from '@testing-library/dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { closePage, installClaude, installRecorders, loadPage, newPerson, newWorld, removeRecorders, type World } from './page-test-kit.ts'

const held = vi.hoisted(() => ({ roots: [] as { unmount(): void }[] }))
vi.mock('react-dom/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-dom/client')>()
  return {
    ...real,
    createRoot: (...args: Parameters<typeof real.createRoot>) => {
      const root = real.createRoot(...args)
      held.roots.push(root)
      return root
    },
  }
})

let w: World
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  w = newWorld()
  installRecorders(w)
})
afterEach(async () => {
  await closePage(held)
  removeRecorders()
  delete window.claude
  document.body.innerHTML = ''
})

it('shows "Your text is still in the box." only while the box has text, and closes Try again when it is empty', async () => {
  const user = newPerson(w)
  installClaude(w, { db: false, reply: () => Promise.reject({ code: 'rate_limited' }) as never })
  await loadPage(held)
  await user.click(within(document.querySelector('nav.toc') as HTMLElement).getByRole('button', { name: 'Practice partner' }))
  const partner = () => within(document.getElementById('practice-partner')!)
  await user.click(partner().getByRole('radio', { name: 'My own situation' }))
  await user.type(partner().getByRole('textbox', { name: 'Write the listener, your request and your facts' }), 'invented notes about a kite shop')
  await user.click(partner().getByRole('button', { name: 'Start the talk' }))
  const box = () => partner().getByRole('textbox', { name: 'Your message' }) as HTMLTextAreaElement
  await user.type(box(), 'my invented opening')
  await user.click(partner().getByRole('button', { name: 'Send' }))
  await partner().findByText(/The partner could not answer: Too many requests/)
  expect(partner().getByText(/Your text is still in the box\./)).toBeTruthy()
  expect((partner().getByRole('button', { name: 'Try again' }) as HTMLButtonElement).disabled).toBe(false)

  await user.clear(box())
  expect(partner().queryByText(/Your text is still in the box/)).toBeNull()
  expect(partner().getByText(/The partner could not answer: Too many requests/)).toBeTruthy()
  expect((partner().getByRole('button', { name: 'Try again' }) as HTMLButtonElement).disabled).toBe(true)

  await user.type(box(), 'a new try')
  await waitFor(() => expect(partner().getByText(/Your text is still in the box\./)).toBeTruthy())
  expect((partner().getByRole('button', { name: 'Try again' }) as HTMLButtonElement).disabled).toBe(false)
})
