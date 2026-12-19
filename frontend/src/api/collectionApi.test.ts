import { afterEach, expect, it, vi } from 'vitest'
import { createHttpApi } from './client'
import { createMockApi } from './mocks/mockApi'
import { session } from './session'

afterEach(() => {
    session.clear()
    vi.unstubAllGlobals()
})

it('sends authenticated playlist bodies and accepts empty favorite/delete responses', async () => {
    session.setSession({ access_token: 'fixture-token', expires_in: 28800 })
    const fetch = vi.fn()
        .mockResolvedValueOnce(Response.json({ id: 'list' }, { status: 201 }))
        .mockResolvedValueOnce(Response.json({ tracks: [] }))
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    const api = createHttpApi('/api/v1')
    const body = { name: 'Playlist', visibility: 'private' } as const

    await api.createPlaylist(body)
    await api.reorderPlaylistTracks('list', { track_ids: ['first', 'second'] })
    await expect(api.addFavorite('first')).resolves.toBeUndefined()
    await expect(api.deletePlaylist('list')).resolves.toBeUndefined()

    expect(fetch).toHaveBeenNthCalledWith(1, '/api/v1/playlists', expect.objectContaining({
        method: 'POST', body: JSON.stringify(body),
        headers: expect.objectContaining({ Authorization: 'Bearer fixture-token' }),
    }))
    expect(fetch).toHaveBeenNthCalledWith(2, '/api/v1/playlists/list/tracks', expect.objectContaining({
        method: 'PUT', body: JSON.stringify({ track_ids: ['first', 'second'] }),
    }))
    expect(fetch).toHaveBeenNthCalledWith(3, '/api/v1/users/me/favorites/first', expect.objectContaining({ method: 'PUT' }))
    expect(fetch).toHaveBeenNthCalledWith(4, '/api/v1/playlists/list', expect.objectContaining({ method: 'DELETE' }))
})

it('does not replay a rejected favorite mutation under another account', async () => {
    session.setSession({ access_token: 'account-a', expires_in: 28800 })
    let respond!: (response: Response) => void
    const fetch = vi.fn(() => new Promise<Response>((resolve) => { respond = resolve }))
    vi.stubGlobal('fetch', fetch)
    const pending = createHttpApi('/api/v1').addFavorite('track')
    session.setSession({ access_token: 'account-b', expires_in: 28800 }, true)
    respond(Response.json({ code: 'unauthorized' }, { status: 401 }))

    await expect(pending).rejects.toMatchObject({ status: 401 })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(session.getToken()).toBe('account-b')
})

it('retries a favorite mutation with the token refreshed by its own request', async () => {
    session.setSession({ access_token: 'account-a', expires_in: 28800 })
    const fetch = vi.fn()
        .mockResolvedValueOnce(Response.json({ code: 'unauthorized' }, { status: 401 }))
        .mockResolvedValueOnce(Response.json({ access_token: 'account-a-new', token_type: 'bearer', expires_in: 28800 }))
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)

    await expect(createHttpApi('/api/v1').addFavorite('track')).resolves.toBeUndefined()
    expect(fetch).toHaveBeenNthCalledWith(3, '/api/v1/users/me/favorites/track', expect.objectContaining({
        method: 'PUT', headers: expect.objectContaining({ Authorization: 'Bearer account-a-new' }),
    }))
})

it('enforces mock playlist visibility, ownership and track ordering for two accounts', async () => {
    const api = createMockApi({ latencyMs: 0 })
    await api.loginUser({ email: 'demo@example.com', password: 'password123' })
    const [first, second] = (await api.listTracks({ page_size: 2 })).items
    const playlist = await api.createPlaylist({ name: 'Private', visibility: 'private' })
    const path = playlist.id

    const append = await Promise.allSettled([
        api.addPlaylistTrack(path, { track_id: first.id }),
        api.addPlaylistTrack(path, { track_id: first.id }),
    ])
    expect(append.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(append).toContainEqual({ status: 'rejected', reason: expect.objectContaining({ status: 409 }) })
    await api.addPlaylistTrack(path, { track_id: second.id })
    await expect(api.reorderPlaylistTracks(path, { track_ids: [second.id, second.id] }))
        .rejects.toMatchObject({ status: 422 })
    const ordered = await api.reorderPlaylistTracks(path, { track_ids: [second.id, first.id] })
    expect(ordered.tracks.map((track) => track.id)).toEqual([second.id, first.id])

    await api.loginUser({ email: 'ilya@example.com', password: 'password123' })
    await expect(api.listPlaylists()).resolves.toMatchObject({ items: [] })
    await expect(api.getPlaylist(path)).rejects.toMatchObject({ status: 404 })
    await expect(api.deletePlaylist(path)).rejects.toMatchObject({ status: 404 })

    await api.loginUser({ email: 'demo@example.com', password: 'password123' })
    await api.updatePlaylist(path, { visibility: 'public' })
    await api.loginUser({ email: 'ilya@example.com', password: 'password123' })
    await expect(api.getPlaylist(path)).resolves.toMatchObject({ owner: { login: 'Demo' } })
    await expect(api.updatePlaylist(path, { name: 'Forbidden' })).rejects.toMatchObject({ status: 403 })
    await expect(api.removePlaylistTrack(path, first.id)).rejects.toMatchObject({ status: 403 })
})

it('keeps mock favorites idempotent and isolated by account', async () => {
    const api = createMockApi({ latencyMs: 0 })
    const owner = { email: 'demo@example.com', password: 'password123' }
    await api.loginUser(owner)
    const [track] = (await api.listTracks({ page_size: 1 })).items
    await api.addFavorite(track.id)
    await api.addFavorite(track.id)
    await expect(api.listFavorites()).resolves.toMatchObject({ items: [track], total: 1 })

    await api.loginUser({ email: 'ilya@example.com', password: 'password123' })
    await expect(api.listFavorites()).resolves.toMatchObject({ items: [], total: 0 })
    await api.removeFavorite(track.id)

    await api.loginUser(owner)
    await expect(api.listFavorites()).resolves.toMatchObject({ total: 1 })
    await api.removeFavorite(track.id)
    await api.removeFavorite(track.id)
    await expect(api.listFavorites()).resolves.toMatchObject({ items: [], total: 0 })
})
