import type { CollectionApi } from '../collectionApi'
import { ApiError, CODE_MESSAGES } from '../errors'
import type { ListPlaylistsQuery, Playlist, PlaylistPatch, Track, User } from '../types'
import { MOCK_TRACKS } from './data'

function fail(status: 403 | 404 | 409 | 422): never {
    const codes = { 403: 'forbidden', 404: 'not_found', 409: 'conflict', 422: 'validation_error' } as const
    const code = codes[status]
    throw new ApiError({ kind: 'http', status, code, message: CODE_MESSAGES[code] })
}

function paginate<T>(items: T[], query: ListPlaylistsQuery = {}) {
    const { page = 1, page_size = 20 } = query
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(page_size) || page_size < 1 || page_size > 100) {
        fail(422)
    }
    const start = (page - 1) * page_size
    return { items: items.slice(start, start + page_size), page, page_size, total: items.length }
}

function validatePlaylist(body: PlaylistPatch) {
    if (body.name === undefined && body.visibility === undefined) fail(422)
    if (body.name !== undefined && (!body.name.trim() || body.name.includes('\0') || /\p{Surrogate}/u.test(body.name))) fail(422)
    if (body.visibility !== undefined && body.visibility !== 'public' && body.visibility !== 'private') fail(422)
}

function findTrack(id: string) {
    const track = MOCK_TRACKS.find((item) => item.id === id)
    if (!track) fail(404)
    return track
}

export function createMockCollections(getUser: () => Promise<User>): CollectionApi {
    const playlists = new Map<string, Playlist>()
    const favorites = new Map<string, Map<string, Track>>()

    function readPlaylist(id: string, user: User, editing = false) {
        const playlist = playlists.get(id)
        if (!playlist || (playlist.visibility === 'private' && playlist.owner_id !== user.id)) fail(404)
        if (editing && playlist.owner_id !== user.id) fail(403)
        return playlist
    }

    function save(playlist: Playlist) {
        playlists.set(playlist.id, playlist)
        return playlist
    }

    async function userFavorites() {
        const { id } = await getUser()
        const current = favorites.get(id) ?? new Map<string, Track>()
        favorites.set(id, current)
        return current
    }

    return {
        async listPlaylists(query) {
            const { id } = await getUser()
            return paginate([...playlists.values()].reverse().filter(
                (playlist) => playlist.owner_id === id || playlist.visibility === 'public',
            ), query)
        },
        async createPlaylist(body) {
            const { id, login } = await getUser()
            validatePlaylist(body)
            return save({
                id: crypto.randomUUID(), owner_id: id, owner: { id, login },
                name: body.name, visibility: body.visibility, cover_url: null, tracks: [],
            })
        },
        async getPlaylist(id) {
            return readPlaylist(id, await getUser())
        },
        async updatePlaylist(id, body) {
            const playlist = readPlaylist(id, await getUser(), true)
            validatePlaylist(body)
            return save({
                ...playlist, name: body.name ?? playlist.name, visibility: body.visibility ?? playlist.visibility,
            })
        },
        async deletePlaylist(id) {
            readPlaylist(id, await getUser(), true)
            playlists.delete(id)
        },
        async addPlaylistTrack(id, { track_id }) {
            const playlist = readPlaylist(id, await getUser(), true)
            const track = findTrack(track_id)
            if (playlist.tracks.some((item) => item.id === track_id)) fail(409)
            return save({ ...playlist, tracks: [...playlist.tracks, track] })
        },
        async reorderPlaylistTracks(id, { track_ids }) {
            const playlist = readPlaylist(id, await getUser(), true)
            const byId = new Map(playlist.tracks.map((track) => [track.id, track]))
            if (byId.size !== track_ids.length || new Set(track_ids).size !== track_ids.length) fail(422)
            const tracks = track_ids.map((trackId) => byId.get(trackId) ?? fail(422))
            return save({ ...playlist, tracks })
        },
        async removePlaylistTrack(id, trackId) {
            const playlist = readPlaylist(id, await getUser(), true)
            const tracks = playlist.tracks.filter((track) => track.id !== trackId)
            if (tracks.length === playlist.tracks.length) fail(404)
            return save({ ...playlist, tracks })
        },
        async listFavorites(query) {
            const current = await userFavorites()
            return paginate([...current.values()].reverse(), query)
        },
        async addFavorite(trackId) {
            const current = await userFavorites()
            current.set(trackId, findTrack(trackId))
        },
        async removeFavorite(trackId) {
            const current = await userFavorites()
            findTrack(trackId)
            current.delete(trackId)
        },
    }
}
