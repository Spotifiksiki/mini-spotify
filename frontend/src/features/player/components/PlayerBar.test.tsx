// @vitest-environment jsdom

import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest'

import type { Track } from '../../../api'
import { usePlayer } from '../usePlayer'
import { initialPlayerState } from '../playerReducer'

import { PlayerBar } from './PlayerBar'
import { PlayPauseButton } from './PlayPauseButton'
import { ProgressBar } from './ProgressBar'
import { VolumeControl } from './VolumeControl'
import { TrackInfo } from './TrackInfo'

vi.mock('../usePlayer', () => ({ usePlayer: vi.fn() }))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

    container = document.createElement('div')
    document.body.appendChild(container)

    root = createRoot(container)
})

afterEach(() => {
    act(() => {
        root.unmount()
    })

    container.remove()

    vi.unstubAllGlobals()
})

function render(element: ReactNode): void {
    act(() => {
        root.render(element)
    })
}

function getElement<T extends HTMLElement>(
    selector: string,
): T {
    const element = container.querySelector<T>(selector)

    if (!element) {
        throw new Error(`Element not found: ${selector}`)
    }

    return element
}

function click(element: HTMLElement): void {
    act(() => {
        element.click()
    })
}

function changeRange(
    element: HTMLInputElement,
    value: number,
): void {
    const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
    )?.set

    if (!setter) {
        throw new Error('Input value setter not found')
    }

    act(() => {
        setter.call(element, String(value))

        element.dispatchEvent(
            new Event('input', { bubbles: true }),
        )
    })
}

describe('PlayPauseButton', () => {
    it('calls playback handler', () => {
        const onClick = vi.fn()

        render(
            <PlayPauseButton
                isPlaying={false}
                onClick={onClick}
            />,
        )

        click(
            getElement<HTMLButtonElement>(
                'button[aria-label="Воспроизвести"]',
            ),
        )

        expect(onClick).toHaveBeenCalledTimes(1)
    })

    it('displays pause action while playing', () => {
        render(
            <PlayPauseButton
                isPlaying
                onClick={vi.fn()}
            />,
        )

        expect(
            container.querySelector(
                'button[aria-label="Пауза"]',
            ),
        ).not.toBeNull()
    })
})

describe('PlayerBar', () => {
    it('allows pausing while a track is loading', () => {
        const pause = vi.fn()
        const play = vi.fn()
        vi.mocked(usePlayer).mockReturnValue({
            state: {
                ...initialPlayerState,
                currentTrack: {
                    id: 'track-1',
                    title: 'Test track',
                    artist: 'Test artist',
                    duration_ms: 120000,
                } as Track,
                status: 'loading',
            },
            play,
            pause,
            playTrack: vi.fn(),
            seek: vi.fn(),
            setVolume: vi.fn(),
            stop: vi.fn(),
            addToQueue: vi.fn(),
            removeFromQueue: vi.fn(),
            clearQueue: vi.fn(),
            playNext: vi.fn(),
            playPrevious: vi.fn(),
        })

        render(<PlayerBar />)
        const button = getElement<HTMLButtonElement>(
            'button[aria-label="Пауза"]',
        )
        expect(button.disabled).toBe(false)
        click(button)

        expect(pause).toHaveBeenCalledTimes(1)
        expect(play).not.toHaveBeenCalled()
    })
})

describe('ProgressBar', () => {
    it('calls seek handler with selected position', () => {
        const onSeek = vi.fn()

        render(
            <ProgressBar
                currentTime={20}
                duration={100}
                onSeek={onSeek}
            />,
        )

        const slider = getElement<HTMLInputElement>(
            'input[aria-label="Позиция воспроизведения"]',
        )

        changeRange(slider, 50)

        expect(onSeek).toHaveBeenCalledWith(50)
    })

    it('disables seeking without duration', () => {
        render(
            <ProgressBar
                currentTime={0}
                duration={0}
                onSeek={vi.fn()}
            />,
        )

        const slider = getElement<HTMLInputElement>(
            'input[type="range"]',
        )

        expect(slider.disabled).toBe(true)
    })
})

describe('VolumeControl', () => {
    it('changes volume', () => {
        const onChange = vi.fn()

        render(
            <VolumeControl
                volume={0.75}
                onChange={onChange}
            />,
        )

        const slider = getElement<HTMLInputElement>(
            'input[aria-label="Громкость"]',
        )

        changeRange(slider, 0.5)

        expect(onChange).toHaveBeenCalledWith(0.5)
    })

    it('mutes and restores previous volume', () => {
        const onChange = vi.fn()

        render(
            <VolumeControl
                volume={0.75}
                onChange={onChange}
            />,
        )

        click(
            getElement<HTMLButtonElement>(
                'button[aria-label="Выключить звук"]',
            ),
        )

        expect(onChange).toHaveBeenLastCalledWith(0)

        render(
            <VolumeControl
                volume={0}
                onChange={onChange}
            />,
        )

        click(
            getElement<HTMLButtonElement>(
                'button[aria-label="Включить звук"]',
            ),
        )

        expect(onChange).toHaveBeenLastCalledWith(0.75)
    })
})

describe('TrackInfo', () => {
    it('displays track title and artist', () => {
        render(
            <TrackInfo
                title="Test track"
                artist="Test artist"
            />,
        )

        expect(
            getElement('.player-track__title').textContent,
        ).toBe('Test track')

        expect(
            getElement('.player-track__artist').textContent,
        ).toBe('Test artist')
    })

    it('displays placeholder without selected track', () => {
        render(<TrackInfo />)

        expect(
            getElement('.player-track__title').textContent,
        ).toBe('Трек не выбран')

        expect(
            container.querySelector(
                '.player-track__placeholder',
            ),
        ).not.toBeNull()
    })
})
