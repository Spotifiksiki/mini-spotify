// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { api } from '../api'
import { MOCK_TRACKS } from '../api/mocks/data'
import { PlayerProvider } from '../features/player'
import RecommendationsPage from './RecommendationsPage'

it('chooses a source by artist and title and opens Similar on page one', async () => {
 Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
 const empty = { items: [], total: 0, page: 1, page_size: 20 }
 const source = MOCK_TRACKS[0]
 vi.spyOn(api, 'getPopular').mockResolvedValue(empty)
 vi.spyOn(api, 'listTracks').mockResolvedValue({ ...empty, total: 1, items: [source] })
 const similar = vi.spyOn(api, 'getSimilar').mockResolvedValue(empty)
 const container = document.createElement('div')
 const root = createRoot(container)
 try {
  await act(async () => root.render(<PlayerProvider><RecommendationsPage/></PlayerProvider>))
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click())
  const choice = container.querySelector<HTMLButtonElement>('li button')!
  expect(choice.textContent).toContain(source.artist)
  expect(choice.textContent).toContain(source.title)
  await act(async () => choice.click())
  expect(similar).toHaveBeenCalledWith(source.id, 1)
  expect(container.querySelector('h1')?.textContent).toBe('Похожие треки')
 } finally {
  await act(async () => root.unmount())
  vi.restoreAllMocks()
 }
})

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
  expect(container.textContent).toContain('Рекомендаций пока нет.')
 } finally {
  await act(async () => root.unmount())
  vi.restoreAllMocks()
 }
})
