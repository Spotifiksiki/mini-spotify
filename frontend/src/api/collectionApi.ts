import type {
    ListFavoritesQuery, ListPlaylistsQuery, Playlist, PlaylistOrderWrite,
    PlaylistPage, PlaylistPatch, PlaylistTrackWrite, PlaylistWrite, TrackPage,
} from './types'

export interface CollectionApi {
    listPlaylists(query?: ListPlaylistsQuery): Promise<PlaylistPage>
    createPlaylist(body: PlaylistWrite): Promise<Playlist>
    getPlaylist(id: string): Promise<Playlist>
    updatePlaylist(id: string, body: PlaylistPatch): Promise<Playlist>
    deletePlaylist(id: string): Promise<void>
    addPlaylistTrack(id: string, body: PlaylistTrackWrite): Promise<Playlist>
    reorderPlaylistTracks(id: string, body: PlaylistOrderWrite): Promise<Playlist>
    removePlaylistTrack(id: string, trackId: string): Promise<Playlist>
    listFavorites(query?: ListFavoritesQuery): Promise<TrackPage>
    addFavorite(trackId: string): Promise<void>
    removeFavorite(trackId: string): Promise<void>
}
