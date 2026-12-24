// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../api'
import { session } from '../api/session'
import type { AiSearchResponse, Track } from '../api'
import { PlayerProvider, usePlayer } from '../features/player'
import type { PlayerContextValue } from '../features/player/types'
import DiscoverPage from './MusicDnaPage'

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
    session.clear()
    vi.spyOn(api, 'getPopular').mockResolvedValue({items:[], page:1, page_size:20, total:0})
    vi.spyOn(api, 'listListeningHistory').mockResolvedValue({items:[], page:1, page_size:50, total:0})
    vi.spyOn(api, 'getAiCapabilities').mockResolvedValue({similarity:true, search:true, for_you:true})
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
    await act(async () => container.querySelector<HTMLButtonElement>('[data-dna-panel="search"]')!.click())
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

it('shows disabled features honestly without issuing inference requests', async () => {
    vi.mocked(api.getAiCapabilities).mockResolvedValue({similarity:false, search:false, for_you:false})
    const search = vi.spyOn(api, 'searchAiTracks')
    const similar = vi.spyOn(api, 'getAiSimilarTracks')
    await act(async () => root.render(<PlayerProvider><DiscoverPage /></PlayerProvider>))
    expect(container.textContent).toContain('Поиск по описанию сейчас недоступен')
    expect(container.textContent).toContain('Персональная подборка сейчас недоступна')
    expect(container.textContent).toContain('Подбор похожих по звучанию сейчас недоступен')
    const example = container.querySelector<HTMLButtonElement>('.discover__examples button')!
    expect(example.matches(':disabled')).toBe(true)
    await act(async () => example.click())
    expect(search).not.toHaveBeenCalled()
    expect(similar).not.toHaveBeenCalled()
    expect(api.getAiForYou).not.toHaveBeenCalled()
})

it('selects a similar-search source without starting playback', async () => {
    vi.spyOn(api, 'listTracks').mockResolvedValue({items:[track],page:1,page_size:10,total:1})
    const similar = vi.spyOn(api, 'getAiSimilarTracks').mockResolvedValue({items:[],limit:20,model_version:'test',strategy:'audio_similarity'})
    await act(async () => root.render(<PlayerProvider><DiscoverPage /></PlayerProvider>))
    await act(async () => container.querySelector<HTMLButtonElement>('[data-dna-panel="similar"]')!.click())
    const choose = [...container.querySelectorAll('button')].find(button => button.textContent === 'Выбрать трек из каталога')!
    await act(async () => choose.click())
    await act(async () => container.querySelector<HTMLButtonElement>('.track-picker li button')!.click())
    expect(similar).toHaveBeenCalledWith(track.id)
    expect(container.textContent).toContain('Похожие на «Гитарный трек»')
})

it('opens and focuses similar results from a track card and can repeat the same lookup', async () => {
    vi.mocked(api.getAiForYou).mockResolvedValue({
        items: [track], limit: 20, model_version: 'test', strategy: 'cold_start',
        fallback_reason: 'no_positive_signals',
    })
    const similar = vi.spyOn(api, 'getAiSimilarTracks').mockResolvedValue({items:[],limit:20,model_version:'test',strategy:'audio_similarity'})
    await act(async () => root.render(<PlayerProvider><DiscoverPage /></PlayerProvider>))
    await act(async () => container.querySelector<HTMLButtonElement>('[data-dna-panel="for-you"]')!.click())
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Похожие по звучанию: Гитарный трек"]')!
    expect(button.disabled).toBe(false)
    await act(async () => button.click())
    expect(container.querySelector('[data-dna-panel="similar"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement?.id).toBe('similar-heading')
    expect(container.textContent).toContain('Похожих треков пока нет.')
    await act(async () => button.click())
    expect(similar).toHaveBeenCalledTimes(2)
})

it('keeps the classic list available when AI is offline and switches the visible panels', async () => {
    vi.mocked(api.getAiCapabilities).mockRejectedValue(new Error('offline'))
    await act(async () => root.render(<PlayerProvider><DiscoverPage /></PlayerProvider>))
    const alert = container.querySelector('[role="alert"]')!
    expect(alert.closest('section')?.hidden).toBe(true)
    await act(async () => container.querySelector<HTMLButtonElement>('[data-dna-panel="search"]')!.click())
    expect(alert.closest('section')?.hidden).toBe(false)
    await act(async () => container.querySelector<HTMLButtonElement>('[data-dna-panel="catalog"]')!.click())
    expect(alert.closest('section')?.hidden).toBe(true)
    expect(container.querySelector<HTMLDivElement>('.dna-panel')?.hidden).toBe(false)
    expect(container.querySelector('.dna-panel')?.textContent).toContain('Рекомендаций пока нет.')
})
