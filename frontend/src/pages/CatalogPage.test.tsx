// @vitest-environment jsdom
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../api'
import type { Track, TrackPage } from '../api'
import CatalogPage from './CatalogPage'
import { PlayerProvider, usePlayer } from '../features/player'
import type { PlayerContextValue } from '../features/player/types'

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

function searchCatalog(search: string, genre: string) {
    const form = container.querySelector<HTMLFormElement>('form[role="search"]')!
    form.querySelector<HTMLInputElement>('[name="search"]')!.value = search
    form.querySelector<HTMLInputElement>('[name="genre"]')!.value = genre
    form.requestSubmit()
}

function paginationButton(label: string) {
    return [...container.querySelectorAll<HTMLButtonElement>('.catalog-pagination button')]
        .find((button) => button.textContent === label)!
}

function catalogResponse(title: string, page = 1, total = 41): TrackPage {
    return {
        items: [{
            id: '00000000-0000-4000-8000-000000000001',
            title,
            artist: 'Исполнитель',
            album: 'Альбом',
            genre: 'rock',
            duration_ms: 1000,
            cover_url: null,
            attribution: { creator: 'Исполнитель', source_url: 'https://example.com', license: 'CC BY 4.0' },
        }],
        page,
        page_size: 20,
        total,
    }
}

it('sends both filters, keeps them during pagination and resets page on a new search', async () => {
    const listTracks = vi.spyOn(api, 'listTracks')
        .mockImplementation(async (params) => catalogResponse('Трек', params?.page))
    await act(async () => root.render(<PlayerProvider><CatalogPage /></PlayerProvider>))

    expect(listTracks).toHaveBeenLastCalledWith({ q: undefined, genre: undefined, page: 1, page_size: 20 })
    expect(paginationButton('Предыдущая').getAttribute('aria-disabled')).toBe('true')

    await act(async () => searchCatalog('  туман  ', '  rock  '))
    expect(listTracks).toHaveBeenLastCalledWith({ q: 'туман', genre: 'rock', page: 1, page_size: 20 })
    const next = paginationButton('Следующая')
    next.focus()
    await act(async () => next.click())
    expect(listTracks).toHaveBeenLastCalledWith({ q: 'туман', genre: 'rock', page: 2, page_size: 20 })
    expect(container.textContent).toContain('Страница 2 из 3')
    expect(document.activeElement).toBe(next)

    await act(async () => next.click())
    expect(listTracks).toHaveBeenLastCalledWith({ q: 'туман', genre: 'rock', page: 3, page_size: 20 })
    expect(next.getAttribute('aria-disabled')).toBe('true')
    await act(async () => next.click())
    expect(listTracks).toHaveBeenCalledTimes(4)
    await act(async () => paginationButton('Предыдущая').click())
    expect(listTracks).toHaveBeenLastCalledWith({ q: 'туман', genre: 'rock', page: 2, page_size: 20 })

    await act(async () => searchCatalog('туман', 'jazz'))
    expect(listTracks).toHaveBeenLastCalledWith({ q: 'туман', genre: 'jazz', page: 1, page_size: 20 })
    await act(async () => next.click())
    await act(async () => searchCatalog('ночь', 'jazz'))
    expect(listTracks).toHaveBeenLastCalledWith({ q: 'ночь', genre: 'jazz', page: 1, page_size: 20 })
})

it('ignores delayed results from a previous filter and shows an empty filtered result', async () => {
    let resolveOld!: (page: TrackPage) => void
    const listTracks = vi.spyOn(api, 'listTracks')
        .mockResolvedValueOnce(catalogResponse('Начальный трек'))
        .mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve }))
        .mockResolvedValueOnce({ items: [], page: 1, page_size: 20, total: 0 })
    await act(async () => root.render(<PlayerProvider><CatalogPage /></PlayerProvider>))

    await act(async () => searchCatalog('старый запрос', 'rock'))
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Загрузка...')
    expect(container.textContent).not.toContain('Начальный трек')

    await act(async () => searchCatalog('', 'jazz'))
    expect(listTracks).toHaveBeenLastCalledWith({ q: undefined, genre: 'jazz', page: 1, page_size: 20 })
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Ничего не найдено.')
    await act(async () => resolveOld(catalogResponse('Запоздавший трек')))
    expect(container.textContent).not.toContain('Запоздавший трек')
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Ничего не найдено.')
})

it('retries a failed page with its search and genre intact', async () => {
    const listTracks = vi.spyOn(api, 'listTracks')
        .mockResolvedValueOnce(catalogResponse('Каталог'))
        .mockResolvedValueOnce(catalogResponse('Первая страница'))
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce(catalogResponse('Вторая страница', 2))
    await act(async () => root.render(<PlayerProvider><CatalogPage /></PlayerProvider>))
    await act(async () => searchCatalog('трек', 'rock'))
    await act(async () => paginationButton('Следующая').click())
    expect(container.querySelector('[role="alert"]')).not.toBeNull()
    expect(container.textContent).not.toContain('Первая страница')

    await act(async () => {
        [...container.querySelectorAll('button')].find((button) => button.textContent === 'Повторить')!.click()
    })
    expect(listTracks).toHaveBeenLastCalledWith({ q: 'трек', genre: 'rock', page: 2, page_size: 20 })
    expect(container.textContent).toContain('Вторая страница')
})

it('shows an empty catalog', async () => {
    vi.spyOn(api, 'listTracks').mockResolvedValue({ items: [], page: 1, page_size: 20, total: 0 })
    await act(async () => root.render(
        <PlayerProvider>
            <CatalogPage />
        </PlayerProvider>
    ))
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Треков пока нет.')
})

it('announces loading until the catalog API returns', async () => {
    let resolveCatalog!: (page: TrackPage) => void
    vi.spyOn(api, 'listTracks').mockReturnValue(new Promise((resolve) => { resolveCatalog = resolve }))

    await act(async () => root.render(<PlayerProvider><CatalogPage /></PlayerProvider>))
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Загрузка...')

    await act(async () => resolveCatalog({ items: [], page: 1, page_size: 20, total: 0 }))
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Треков пока нет.')
})

it('shows full track metadata and falls back for missing or broken covers', async () => {
    const withCover: Track = {
        id: '00000000-0000-4000-8000-000000000001',
        title: 'ДлинноеНазвание'.repeat(12),
        artist: 'Исполнитель',
        album: 'Альбом',
        genre: 'rock',
        duration_ms: 125_000,
        cover_url: '/covers/example.png',
        attribution: {
            creator: 'Правообладатель',
            source_url: 'https://example.com/track',
            license: 'CC BY 4.0',
            license_url: 'https://creativecommons.org/licenses/by/4.0/',
        },
    }
    const withoutCover: Track = {
        ...withCover,
        id: '00000000-0000-4000-8000-000000000002',
        title: 'Без обложки',
        cover_url: null,
        attribution: { ...withCover.attribution, license_url: null },
    }
    vi.spyOn(api, 'listTracks').mockResolvedValue({
        items: [withCover, withoutCover], page: 1, page_size: 20, total: 2,
    })

    await act(async () => root.render(<PlayerProvider><CatalogPage /></PlayerProvider>))
    const [first, second] = container.querySelectorAll('.track')
    expect(first.querySelector('h2')?.textContent).toBe(withCover.title)
    expect(first.textContent).toContain('Исполнитель')
    expect(first.textContent).toContain('Альбом · rock · 2:05')
    expect(first.querySelector(`a[href="${withCover.attribution.source_url}"]`)?.textContent).toBe('Правообладатель')
    expect(first.querySelector(`a[href="${withCover.attribution.license_url}"]`)?.textContent).toBe('CC BY 4.0')
    expect(second.textContent).toContain('CC BY 4.0')
    expect(second.querySelectorAll('a')).toHaveLength(1)
    expect(second.querySelector('.cover-artwork__fallback')).not.toBeNull()
    const image = first.querySelector('.vinyl-sleeve__front img')!
    expect(image.getAttribute('src')).toBe(withCover.cover_url)

    await act(async () => image.dispatchEvent(new Event('error')))
    expect(first.querySelector('.vinyl-sleeve__front img')).toBeNull()
    expect(first.querySelector('.vinyl-sleeve__front .cover-artwork__fallback')).not.toBeNull()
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

it('adds a catalog track to the playback queue', async () => {
    const track = {
        id: '00000000-0000-4000-8000-000000000001',
        title: 'Тестовый трек',
        artist: 'Автор',
        album: 'Альбом',
        genre: 'rock',
        duration_ms: 1000,
        cover_url: null,
        attribution: {
            creator: 'Автор',
            source_url: 'https://example.com',
            license: 'CC BY 4.0',
            license_url:
                'https://creativecommons.org/licenses/by/4.0/',
        },
    }

    vi.spyOn(api, 'listTracks').mockResolvedValue({
        items: [track],
        page: 1,
        page_size: 20,
        total: 1,
    })

    let player!: PlayerContextValue

    function Probe() {
        player = usePlayer()

        return null
    }

    await act(async () => {
        root.render(
            <PlayerProvider>
                <Probe />
                <CatalogPage />
            </PlayerProvider>,
        )
    })

    const button =
        container.querySelector<HTMLButtonElement>(
            '[aria-label="Добавить Тестовый трек в очередь"]',
        )

    expect(button).not.toBeNull()

    await act(async () => {
        button!.click()
    })

    expect(
        player.state.queue.entries,
    ).toHaveLength(1)

    expect(
        player.state.queue.entries[0]?.track,
    ).toEqual(track)

    expect(player.state.currentTrack).toBeNull()
})

it.each(['.track__actions button', '.track-cover__button'])('creates a playback queue from the catalog list via %s', async (selector) => {
    const firstTrack = {
        id: '00000000-0000-4000-8000-000000000001',
        title: 'Первый трек',
        artist: 'Автор',
        album: 'Альбом',
        genre: 'rock',
        duration_ms: 120_000,
        cover_url: null,
        attribution: {
            creator: 'Автор',
            source_url: 'https://example.com',
            license: 'CC BY 4.0',
            license_url:
                'https://creativecommons.org/licenses/by/4.0/',
        },
    }

    const secondTrack = {
        ...firstTrack,
        id: '00000000-0000-4000-8000-000000000002',
        title: 'Второй трек',
    }

    const thirdTrack = {
        ...firstTrack,
        id: '00000000-0000-4000-8000-000000000003',
        title: 'Третий трек',
    }

    const tracks = [
        firstTrack,
        secondTrack,
        thirdTrack,
    ]

    vi.spyOn(api, 'listTracks').mockResolvedValue({
        items: tracks,
        page: 1,
        page_size: 20,
        total: 3,
    })

    vi.spyOn(
        HTMLMediaElement.prototype,
        'play',
    ).mockResolvedValue(undefined)

    vi.spyOn(
        HTMLMediaElement.prototype,
        'pause',
    ).mockImplementation(() => undefined)

    vi.spyOn(
        HTMLMediaElement.prototype,
        'load',
    ).mockImplementation(() => undefined)

    let player!: PlayerContextValue

    function Probe() {
        const context = usePlayer()

        useEffect(() => {
            player = context
        }, [context])

        return null
    }

    await act(async () => {
        root.render(
            <PlayerProvider
                resolveAudioSource={async () => ({
                    url: '/audio/test-tone.wav',
                    expiresAt: null,
                })}
            >
                <Probe />
                <CatalogPage />
            </PlayerProvider>,
        )
    })

    const trackElements =
        container.querySelectorAll('.track')

    expect(trackElements).toHaveLength(3)

    const playButton =
        trackElements[1]?.querySelector<HTMLButtonElement>(
            selector,
        )

    expect(playButton).toBeDefined()

    await act(async () => {
        playButton!.click()
    })

    expect(
        player.state.queue.entries.map(
            (entry) => entry.track,
        ),
    ).toEqual(tracks)

    expect(
        player.state.queue.currentIndex,
    ).toBe(1)

    expect(
        player.state.currentTrack,
    ).toEqual(secondTrack)
})
