import { useRef, useState } from 'react'
import type { CSSProperties } from 'react'

interface VolumeControlProps {
    volume: number
    onChange: (volume: number) => void
}

export function VolumeControl({
    volume,
    onChange,
}: VolumeControlProps) {
    const previousVolume = useRef(
        volume > 0 ? volume : 1,
    )
    const [touchOpen, setTouchOpen] = useState(false)

    const percent = Math.round(volume * 100)

    const style = {
        '--volume': `${percent}%`,
    } as CSSProperties

    function changeVolume(value: number) {
        if (value > 0) {
            previousVolume.current = value
        }

        onChange(value)
    }

    function toggleMute() {
        if (volume > 0) {
            previousVolume.current = volume
            onChange(0)
        } else {
            onChange(previousVolume.current)
        }
    }

    return (
        <div
            className={`player-volume${touchOpen ? ' player-volume--open' : ''}`}
            style={style}
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                    setTouchOpen(false)
                }
            }}
        >
            <button
                type="button"
                className="player-volume__button"
                aria-label={
                    volume === 0
                        ? 'Включить звук'
                        : 'Выключить звук'
                }
                onClick={toggleMute}
                onPointerDown={(event) => {
                    if (event.pointerType === 'touch') setTouchOpen(true)
                }}
            >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 9v6h4l5 4V5L7 9z" />
                    {volume === 0 ? <path d="m17 9 5 6m0-6-5 6" /> : <>
                        {volume > 0.33 && <path d="M16 8a6 6 0 0 1 0 8" />}
                        {volume > 0.66 && <path d="M19 5a10 10 0 0 1 0 14" />}
                    </>}
                </svg>
            </button>

            <div className="player-volume__popup">
                <div className="player-volume__panel">
                    <span className="player-volume__percent">
                        {percent}%
                    </span>

                    <input
                        className="player-volume__range"
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={volume}
                        aria-label="Громкость"
                        aria-valuetext={`${percent}%`}
                        onChange={(event) => {
                            changeVolume(
                                Number(event.target.value),
                            )
                        }}
                    />
                </div>
            </div>
        </div>
    )
}
