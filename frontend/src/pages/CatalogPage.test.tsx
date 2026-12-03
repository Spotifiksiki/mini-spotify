// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../api'
import CatalogPage from './CatalogPage'
import { PlayerProvider } from '../features/player'

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    vi.spyOn(
        HTMLMediaElement.prototype,
        'pause',
    ).mockImplementation(() => undefined)

    vi.spyOn(
        HTMLMediaElement.prototype,
        'load',
    ).mockImplementation(() => undefined)
})

afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.restoreAllMocks()
})

it('shows an empty catalog', async () => {
    vi.spyOn(api, 'listTracks').mockResolvedValue({ items: [], page: 1, page_size: 20, total: 0 })
    await act(async () => root.render(
        <PlayerProvider>
            <CatalogPage />
        </PlayerProvider>
    ))
    expect(container.textContent).toContain('Треков пока нет.')
})

it('offers retry after a catalog network error', async () => {
    const track = {
        id: '00000000-0000-4000-8000-000000000001',
        title: 'Тестовый трек', artist: 'Автор', album: 'Альбом', genre: 'rock', duration_ms: 1000,
        cover_url: null,
        attribution: { creator: 'Автор', source_url: 'https://example.com', license: 'CC BY 4.0', license_url: 'https://creativecommons.org/licenses/by/4.0/' },
    }
    vi.spyOn(api, 'listTracks')
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce({ items: [track], page: 1, page_size: 20, total: 1 })
    await act(async () => root.render(
        <PlayerProvider>
            <CatalogPage />
        </PlayerProvider>
    ))
    expect(container.textContent).toContain('Повторить')
    await act(async () => {
        [...container.querySelectorAll('button')].find((button) => button.textContent === 'Повторить')!.click()
    })
    expect(container.textContent).toContain('Тестовый трек')
    expect(container.querySelector('button[aria-label="Воспроизвести: Тестовый трек"]')).not.toBeNull()
})
