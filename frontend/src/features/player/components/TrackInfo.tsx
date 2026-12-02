import { useState } from 'react'

interface TrackInfoProps {
    title?: string
    artist?: string
    coverUrl?: string | null
}

export function TrackInfo({
    title,
    artist,
    coverUrl,
}: TrackInfoProps) {
    const [failedUrl, setFailedUrl] =
        useState<string | null>(null)

    const showCover =
        Boolean(coverUrl) && failedUrl !== coverUrl

    return (
        <div className="player-track">
            <div className="player-track__cover">
                {showCover && coverUrl ? (
                    <img
                        src={coverUrl}
                        alt=""
                        onError={() => {
                            setFailedUrl(coverUrl)
                        }}
                    />
                ) : (
                    <div
                        className="player-track__placeholder"
                        aria-hidden="true"
                    >
                        <span className="player-track__disc" />
                    </div>
                )}
            </div>

            <div className="player-track__info">
                <span
                    className="player-track__title"
                    title={title}
                >
                    {title || 'Трек не выбран'}
                </span>

                <span
                    className="player-track__artist"
                    title={artist}
                >
                    {artist || '—'}
                </span>
            </div>
        </div>
    )
}