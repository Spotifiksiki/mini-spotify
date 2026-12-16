import { useState } from 'react'
import type { Track } from '../../api'
import { Button } from '../../components/ui'
import './catalog.css'

type TrackCardProps = {
    track: Track
    playbackActive: boolean
    onTogglePlayback: () => void
    onAddToQueue: () => void
    onShowAiSimilar?: () => void
}

function formatDuration(ms: number): string {
    const totalSeconds = Math.round(ms / 1000)
    return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`
}

export function TrackCard({ track, playbackActive, onTogglePlayback, onAddToQueue, onShowAiSimilar }: TrackCardProps) {
    const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null)
    const { attribution, cover_url: coverUrl } = track
    const showCover = coverUrl && coverUrl !== failedCoverUrl
    const playbackLabel = playbackActive ? 'Пауза' : 'Воспроизвести'

    return (
        <li className="track">
            <div className="track__cover" aria-hidden="true">
                {showCover ? (
                    <img src={coverUrl} alt="" loading="lazy" onError={() => setFailedCoverUrl(coverUrl)} />
                ) : (
                    <span className="track__cover-placeholder">♪</span>
                )}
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
                <Button aria-label={`${playbackLabel}: ${track.title}`} onClick={onTogglePlayback}>
                    {playbackLabel}
                </Button>
                <Button aria-label={`Добавить ${track.title} в очередь`} variant="secondary" onClick={onAddToQueue}>
                    В очередь
                </Button>
                {onShowAiSimilar && (
                    <Button aria-label={`Похожие по звучанию: ${track.title}`} variant="ghost" onClick={onShowAiSimilar}>
                        Похожие по звучанию
                    </Button>
                )}
            </div>
        </li>
    )
}
