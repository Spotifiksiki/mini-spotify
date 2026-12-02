import { useRef } from 'react'
import type { CSSProperties } from 'react'

import mutedIcon from '../assets/volume-down.png'
import lowIcon from '../assets/low-volume.png'
import mediumIcon from '../assets/medium-volume.png'
import highIcon from '../assets/high-volume.png'

interface VolumeControlProps {
    volume: number
    onChange: (volume: number) => void
}

function getVolumeIcon(volume: number): string {
    if (volume === 0) {
        return mutedIcon
    }

    if (volume <= 0.33) {
        return lowIcon
    }

    if (volume <= 0.66) {
        return mediumIcon
    }

    return highIcon
}

export function VolumeControl({
    volume,
    onChange,
}: VolumeControlProps) {
    const previousVolume = useRef(
        volume > 0 ? volume : 1,
    )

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
            className="player-volume"
            style={style}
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
            >
                <img
                    src={getVolumeIcon(volume)}
                    alt=""
                    draggable={false}
                />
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