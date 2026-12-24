// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { api } from '../../api'
import { MOCK_TRACKS } from '../../api/mocks/data'
import { TrackPicker } from './TrackPicker'

it('shows compact cover rows with fallback, filters, paginates and selects the track', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const covered = { ...MOCK_TRACKS[0], cover_url: '/covers/test.png' }
    const fallback = { ...MOCK_TRACKS[1], cover_url: null }
    const list = vi.spyOn(api, 'listTracks').mockImplementation(async (query) => ({
        items: query?.q ? [covered] : query?.page === 2 ? [fallback] : [covered, fallback],
        page: query?.page ?? 1, page_size: 10, total: query?.q ? 1 : 12,
    }))
    const choose = vi.fn()
    const container = document.createElement('div')
    const root = createRoot(container)
    try {
        await act(async () => root.render(<TrackPicker choose={choose} />))
        expect(container.querySelector('.track-picker__cover img')?.getAttribute('src')).toBe('/covers/test.png')
        expect(container.querySelector('.track-picker__cover .cover-artwork__fallback')).not.toBeNull()
        const row = container.querySelector<HTMLButtonElement>('.track-picker__row')!
        expect(row.textContent).toContain(covered.title)
        expect(row.textContent).toContain(covered.artist)
        await act(async () => container.querySelector<HTMLButtonElement>('.track-picker__pagination button:last-child')!.click())
        expect(list).toHaveBeenLastCalledWith({ q: undefined, page: 2, page_size: 10 })
        const form = container.querySelector('form')!
        form.querySelector('input')!.value = covered.title
        await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
        expect(list).toHaveBeenLastCalledWith({ q: covered.title, page: 1, page_size: 10 })
        await act(async () => container.querySelector<HTMLButtonElement>('.track-picker__row')!.click())
        expect(choose).toHaveBeenCalledWith(covered)
    } finally {
        await act(async () => root.unmount())
        vi.restoreAllMocks()
    }
})
