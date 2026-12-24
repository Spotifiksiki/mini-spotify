import { formatTime } from '../formatTime'
import type { CSSProperties } from 'react'

interface ProgressBarProps {
    currentTime: number
    duration: number
    disabled?: boolean
    onSeek: (seconds: number) => void
}

export function ProgressBar({
    currentTime,
    duration,
    disabled = false,
    onSeek,
}: ProgressBarProps) {
    const safeDuration = Number.isFinite(duration)
        ? Math.max(0, duration)
        : 0

    const safeTime = Number.isFinite(currentTime)
        ? Math.min(
            safeDuration,
            Math.max(0, currentTime),
        )
        : 0

    const progress = safeDuration > 0
        ? (safeTime / safeDuration) * 100
        : 0

    const style = {
        '--progress': `${progress}%`,
        '--progress-ratio': progress / 100,
    } as CSSProperties

    const isDisabled = disabled || safeDuration === 0

    return (
        <div
            className="player-progress"
            style={style}
        >
            <div
                className="player-progress__track"
                aria-hidden="true"
            >
                <div className="player-progress__fill">
                    <span className="player-progress__thumb" />
                </div>
            </div>
            <input
                className="player-progress__range"
                type="range"
                min={0}
                max={safeDuration || 1}
                step={0.1}
                value={safeTime}
                disabled={isDisabled}
                aria-label="Позиция воспроизведения"
                aria-valuetext={
                    `${formatTime(safeTime)} из ` +
                    formatTime(safeDuration)
                }
                onChange={(event) => {
                    onSeek(Number(event.target.value))
                }}
            />
        </div>
    )
}