// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { api } from '../api'
import { PlayerProvider } from '../features/player'
import RecommendationsPage from './RecommendationsPage'

it('shows an empty Popular response and allows retry after an API error', async () => {
 Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
 const load = vi.spyOn(api, 'getPopular').mockRejectedValueOnce(new Error('offline'))
   .mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20 })
 const container = document.createElement('div')
 const root = createRoot(container)
 try {
  await act(async () => root.render(<PlayerProvider><RecommendationsPage/></PlayerProvider>))
  expect(container.querySelector('[role="alert"]')).not.toBeNull()
  await act(async () => container.querySelector<HTMLButtonElement>('[role="alert"] button')!.click())
  expect(load).toHaveBeenCalledTimes(2)
  expect(container.textContent).toContain('No recommendations yet.')
 } finally {
  await act(async () => root.unmount())
  vi.restoreAllMocks()
 }
})
