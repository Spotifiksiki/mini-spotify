import type { ReactNode } from 'react'
import type { Track } from '../../api'
import { TrackCard } from '../catalog/TrackCard'
import { usePlayer } from '../player'

export function CollectionTrackList({ tracks, actions }: {
    tracks: Track[]
    actions: (track: Track, index: number) => ReactNode
}) {
    const { state, playTrack, play, pause, addToQueue } = usePlayer()
    const active = state.status === 'playing' || state.status === 'loading'

    function toggle(track: Track) {
        if (state.currentTrack?.id !== track.id) void playTrack(track, tracks)
        else if (active) pause()
        else void play()
    }

    return (
        <ul className="track-list collection-tracks">
            {tracks.map((track, index) => (
                <TrackCard key={track.id} track={track}
                    playbackActive={active && state.currentTrack?.id === track.id}
                    onTogglePlayback={() => toggle(track)}
                    onAddToQueue={() => addToQueue(track)}
                    actions={actions(track, index)} />
            ))}
        </ul>
    )
}
