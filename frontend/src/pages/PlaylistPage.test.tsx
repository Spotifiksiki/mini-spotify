// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, ApiError, session } from '../api'
import type { Playlist, Track, User } from '../api'
import { PlayerProvider } from '../features/player'
import PlaylistPage from './PlaylistPage'

const user: User = { id: '00000000-0000-4000-8000-00000000a001', login: 'Listener', email: 'owner@example.test' }
const playlist: Playlist = {
    id: '00000000-0000-4000-8000-00000000b001',
    name: 'Late night',
    owner_id: user.id,
    owner: { id: user.id, login: user.login },
    visibility: 'public',
    cover_url: null,
    tracks: [],
}
const track: Track = {
    id: '00000000-0000-4000-8000-00000000c001',
    title: 'Afterglow', artist: 'Artist', album: 'Album', genre: 'rock', duration_ms: 1000, cover_url: null,
    attribution: { creator: 'Artist', source_url: 'https://example.test', license: 'CC0' },
}

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let router: ReturnType<typeof createMemoryRouter> | undefined

beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    session.setSession({ access_token: 'fixture-token', expires_in: 28800 })
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined)
})

afterEach(async () => {
    await act(async () => root.unmount())
    router?.dispose()
    container.remove()
    session.clear()
    vi.restoreAllMocks()
})

async function openPlaylist() {
    router = createMemoryRouter([
        { path: '/playlists/:playlistId', element: <PlayerProvider><PlaylistPage /></PlayerProvider> },
    ], { initialEntries: [`/playlists/${playlist.id}`] })
    await act(async () => root.render(<RouterProvider router={router!} />))
}

it('shows public tracks to a non-owner without rendering write controls', async () => {
    vi.spyOn(api, 'getPlaylist').mockResolvedValue({ ...playlist, tracks: [track] })
    vi.spyOn(api, 'getCurrentUser').mockResolvedValue({ ...user, id: '00000000-0000-4000-8000-00000000a002' })
    await openPlaylist()

    expect(container.textContent).toContain('Только просмотр')
    expect(container.textContent).toContain(track.title)
    expect(container.querySelector('form')).toBeNull()
    expect(container.textContent).not.toContain('Добавить треки')
    expect(container.textContent).not.toContain('Удалить')
})

it('does not disclose a private playlist if the API returns 404', async () => {
    vi.spyOn(api, 'getPlaylist').mockRejectedValue(new ApiError({ kind: 'http', status: 404, message: 'Not found' }))
    vi.spyOn(api, 'getCurrentUser').mockResolvedValue(user)
    await openPlaylist()

    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Плейлист не найден или недоступен.')
    expect(container.textContent).not.toContain(playlist.name)
    expect(container.textContent).not.toContain('Повторить')
})

it('shows duplicate-track conflicts without adding an extra track', async () => {
    vi.spyOn(api, 'getPlaylist').mockResolvedValue(playlist)
    vi.spyOn(api, 'getCurrentUser').mockResolvedValue(user)
    vi.spyOn(api, 'listTracks').mockResolvedValue({ items: [track], page: 1, page_size: 20, total: 1 })
    const add = vi.spyOn(api, 'addPlaylistTrack')
        .mockRejectedValue(new ApiError({ kind: 'http', status: 409, message: 'Conflict' }))
    await openPlaylist()

    const togglePicker = [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Добавить треки')!
    await act(async () => togglePicker.click())
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Добавить в плейлист: Afterglow"]')!.click())

    expect(add).toHaveBeenCalledExactlyOnceWith(playlist.id, { track_id: track.id })
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Этот трек уже есть в плейлисте.')
    expect(container.querySelector('.track-list')).toBeNull()
})
