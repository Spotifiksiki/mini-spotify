import { VinylSleeve } from '../artwork/VinylSleeve'
import type { ReactNode } from 'react'
import type { Track } from '../../api'
import { Button, TrackActionIcon, TrackCoverButton } from '../../components/ui'
import './catalog.css'

type TrackCardProps = {
    track: Track
    playbackActive: boolean
    onTogglePlayback: () => void
    onAddToQueue: () => void
    actions?: ReactNode
}

function formatDuration(ms: number): string {
    const totalSeconds = Math.round(ms / 1000)
    return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`
}

export function TrackCard({ track, playbackActive, onTogglePlayback, onAddToQueue, actions }: TrackCardProps) {
    const { attribution, cover_url: coverUrl } = track
    const playbackLabel = playbackActive ? 'Пауза' : 'Воспроизвести'

    return (
        <li className="track">
            <div className="track-cover">
                <VinylSleeve coverUrl={coverUrl} />
                <TrackCoverButton title={track.title} active={playbackActive} onToggle={onTogglePlayback} />
            </div>
            <div className="track__details">
                <h2 className="track__title">{track.title}</h2>
                <p>{track.artist}</p>
                <p className="muted">{track.album} · {track.genre} · {formatDuration(track.duration_ms)}</p>
                <p className="muted track__attribution">
                    <a href={attribution.source_url} target="_blank" rel="noreferrer">
                        {attribution.creator}
                    </a>
                    {' · '}
                    {attribution.license_url ? (
                        <a href={attribution.license_url} target="_blank" rel="noreferrer">
                            {attribution.license}
                        </a>
                    ) : attribution.license}
                </p>
            </div>
            <div className="track__actions">
                <Button className="track-action" aria-label={`${playbackLabel}: ${track.title}`} title={playbackLabel} onClick={onTogglePlayback}>
                    <TrackActionIcon name={playbackActive ? 'pause' : 'play'} />
                </Button>
                <Button className="track-action" aria-label={`Добавить ${track.title} в очередь`} title="В очередь" variant="secondary" onClick={onAddToQueue}>
                    <TrackActionIcon name="queue" />
                </Button>
                {actions}
            </div>
        </li>
    )
}
