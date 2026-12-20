// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../api'
import { session } from '../api/session'
import type { AiSearchResponse, Track } from '../api'
import { PlayerProvider, usePlayer } from '../features/player'
import type { PlayerContextValue } from '../features/player/types'
import DiscoverPage from './DiscoverPage'

const track: Track = {
    id: '00000000-0000-4000-8000-000000000001',
    title: 'Гитарный трек', artist: 'Автор', album: 'Альбом', genre: 'Acoustic',
    duration_ms: 120_000, cover_url: null,
    attribution: {
        creator: 'Автор', source_url: 'https://example.com/audio',
        license: 'CC BY 4.0', license_url: 'https://creativecommons.org/licenses/by/4.0/',
    },
}

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
    vi.stubEnv('VITE_AI_SEARCH_ENABLED', 'true')
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    vi.spyOn(api, 'getAiForYou').mockResolvedValue({
        items: [], limit: 20, model_version: 'test', strategy: 'cold_start',
        fallback_reason: 'no_positive_signals',
    })
})

afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
})

it('runs search only on action and ignores an older response', async () => {
    const pending = new Map<string, (response: AiSearchResponse) => void>()
    const search = vi.spyOn(api, 'searchAiTracks').mockImplementation((query) =>
        new Promise((resolve) => { pending.set(query, resolve) }),
    )
    await act(async () => root.render(<PlayerProvider><DiscoverPage /></PlayerProvider>))
    expect(search).not.toHaveBeenCalled()
    const examples = [...container.querySelectorAll<HTMLButtonElement>('.discover__examples button')]
    await act(async () => { examples[0].click(); examples[1].click() })
    expect(search).toHaveBeenCalledTimes(2)
    await act(async () => pending.get('upbeat electronic instrumental')!({
        items: [{ track: { ...track, title: 'Новый результат' }, score: 0.1 }],
        model_version: 'test', strategy: 'text_audio_similarity',
    }))
    await act(async () => pending.get('relaxing acoustic guitar music')!({
        items: [{ track: { ...track, title: 'Устаревший результат' }, score: 0.1 }],
        model_version: 'test', strategy: 'text_audio_similarity',
    }))
    expect(container.textContent).toContain('Новый результат')
    expect(container.textContent).not.toContain('Устаревший результат')
})

it('drops Discover results and reloads For You after an account switch', async () => {
    let resolveSearch!: (response: AiSearchResponse) => void
    vi.spyOn(api, 'searchAiTracks').mockImplementation(() => new Promise((resolve) => {
        resolveSearch = resolve
    }))
    session.setSession({ access_token: 'account-a', expires_in: 3600 }, true)
    await act(async () => root.render(<PlayerProvider><DiscoverPage /></PlayerProvider>))
    await act(async () => container.querySelector<HTMLButtonElement>('.discover__examples button')!.click())
    session.setSession({ access_token: 'account-b', expires_in: 3600 }, true)
    await act(async () => {})
    await act(async () => resolveSearch({
        items: [{ track, score: 0.1 }], model_version: 'test', strategy: 'text_audio_similarity',
    }))
    expect(container.textContent).not.toContain(track.title)
    expect(api.getAiForYou).toHaveBeenCalledTimes(2)
})

it('reloads For You after a saved collection preference', async () => {
    await act(async () => root.render(<PlayerProvider><DiscoverPage /></PlayerProvider>))
    expect(api.getAiForYou).toHaveBeenCalledTimes(1)
    await act(async () => window.dispatchEvent(new Event('mini-spotify-preferences-updated')))
    expect(api.getAiForYou).toHaveBeenCalledTimes(2)
})

it('labels cold start honestly and uses the existing player queue', async () => {
    vi.mocked(api.getAiForYou).mockResolvedValue({
        items: [track], limit: 20, model_version: 'test', strategy: 'cold_start',
        fallback_reason: 'no_positive_signals',
    })
    let player!: PlayerContextValue
    function Probe() {
        player = usePlayer()
        return null
    }
    await act(async () => root.render(<PlayerProvider><Probe /><DiscoverPage /></PlayerProvider>))
    expect(container.textContent).toContain('Пока мало ваших прослушиваний')
    const queue = container.querySelector<HTMLButtonElement>('[aria-label="Добавить Гитарный трек в очередь"]')
    expect(queue).not.toBeNull()
    await act(async () => queue!.click())
    expect(player.state.queue.entries[0]?.track).toEqual(track)
})
