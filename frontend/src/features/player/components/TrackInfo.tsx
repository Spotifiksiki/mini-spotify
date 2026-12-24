import { VinylRecord } from '../../artwork/VinylRecord'

interface TrackInfoProps {
    title?: string
    artist?: string
    coverUrl?: string | null
    isPlaying?: boolean
    isExpanded?: boolean
    onToggleExpanded?: () => void
}

export function TrackInfo({ title, artist, coverUrl, isPlaying, isExpanded, onToggleExpanded }: TrackInfoProps) {
    return (
        <div className="player-track">
            <button type="button" className="player-track__cover"
                aria-label={isExpanded ? 'Свернуть виниловый плеер' : 'Открыть виниловый плеер'}
                aria-expanded={isExpanded ?? false} aria-controls={isExpanded ? 'vinyl-player' : undefined}
                disabled={!title} onClick={onToggleExpanded}>
                <VinylRecord coverUrl={coverUrl} isPlaying={isPlaying} />
            </button>
            <div className="player-track__info">
                <span className="player-track__title" title={title}>{title || 'Трек не выбран'}</span>
                <span className="player-track__artist" title={artist}>{artist || '—'}</span>
            </div>
        </div>
    )
}
