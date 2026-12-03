// @vitest-environment jsdom
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../api'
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

it('creates a playback queue from the catalog list', async () => {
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
            '.track__actions button',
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