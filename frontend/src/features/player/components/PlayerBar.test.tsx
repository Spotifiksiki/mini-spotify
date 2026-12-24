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
import { SkipButton } from './SkipButton'
import { QueueButton } from './QueueButton'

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
            clearPreviousTracks: vi.fn(),
            clearUpcomingTracks: vi.fn(),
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
                '.cover-artwork__fallback',
            ),
        ).not.toBeNull()
    })
})

describe('SkipButton', () => {
    it('calls the previous track handler', () => {
        const onClick = vi.fn()

        render(
            <SkipButton
                direction="previous"
                disabled={false}
                onClick={onClick}
            />,
        )

        click(
            getElement<HTMLButtonElement>(
                '[aria-label="Предыдущий трек"]',
            ),
        )

        expect(onClick).toHaveBeenCalledTimes(1)
    })

    it('calls the next track handler', () => {
        const onClick = vi.fn()

        render(
            <SkipButton
                direction="next"
                disabled={false}
                onClick={onClick}
            />,
        )

        click(
            getElement<HTMLButtonElement>(
                '[aria-label="Следующий трек"]',
            ),
        )

        expect(onClick).toHaveBeenCalledTimes(1)
    })

    it('disables unavailable navigation', () => {
        const onClick = vi.fn()

        render(
            <SkipButton
                direction="next"
                disabled
                onClick={onClick}
            />,
        )

        const button =
            getElement<HTMLButtonElement>(
                '[aria-label="Следующий трек"]',
            )

        expect(button.disabled).toBe(true)

        click(button)

        expect(onClick).not.toHaveBeenCalled()
    })
})

describe('QueueButton', () => {
    it('opens the queue', () => {
        const onClick = vi.fn()

        render(
            <QueueButton
                isOpen={false}
                onClick={onClick}
            />,
        )

        const button =
            getElement<HTMLButtonElement>(
                '[aria-label="Открыть очередь"]',
            )

        expect(
            button.getAttribute('aria-expanded'),
        ).toBe('false')

        click(button)

        expect(onClick).toHaveBeenCalledTimes(1)
    })

    it('indicates an open queue', () => {
        render(
            <QueueButton
                isOpen
                onClick={vi.fn()}
            />,
        )

        const button =
            getElement<HTMLButtonElement>(
                '[aria-label="Скрыть очередь"]',
            )

        expect(
            button.getAttribute('aria-expanded'),
        ).toBe('true')

        expect(
            button.classList.contains(
                'player-queue-button--active',
            ),
        ).toBe(true)
    })
})

it('recovers the label when a broken cover is replaced by another track', () => {
    render(<TrackInfo title="First" coverUrl="/broken.jpg" />)
    act(() => getElement('img').dispatchEvent(new Event('error')))
    expect(container.querySelector('img')).toBeNull()
    render(<TrackInfo title="Second" coverUrl="/working.jpg" />)
    expect(getElement('img').getAttribute('src')).toBe('/working.jpg')
})

it('passes the current cover and playback state to both vinyl views', () => {
    const controls = {
        play: vi.fn(), pause: vi.fn(), playTrack: vi.fn(), seek: vi.fn(),
        setVolume: vi.fn(), stop: vi.fn(), addToQueue: vi.fn(), removeFromQueue: vi.fn(),
        clearQueue: vi.fn(), playNext: vi.fn(), playPrevious: vi.fn(),
        clearPreviousTracks: vi.fn(), clearUpcomingTracks: vi.fn(),
    }
    const track = { id: 'one', title: 'First', artist: 'Artist', cover_url: '/first.jpg' } as Track
    vi.mocked(usePlayer).mockReturnValue({ ...controls, state: {
        ...initialPlayerState, currentTrack: track, status: 'playing',
    } })
    render(<PlayerBar />)
    expect(getElement('.vinyl-record').getAttribute('data-playing')).toBe('true')
    expect(getElement('img').getAttribute('src')).toBe('/first.jpg')
    click(getElement('button[aria-label="Открыть виниловый плеер"]'))
    expect(container.querySelectorAll('.vinyl-record')).toHaveLength(2)
    expect(getElement('#vinyl-player').textContent).toContain('First')
    vi.mocked(usePlayer).mockReturnValue({ ...controls, state: {
        ...initialPlayerState, currentTrack: { ...track, title: 'Second', cover_url: '/second.jpg' }, status: 'paused',
    } })
    render(<PlayerBar />)
    expect([...container.querySelectorAll('.vinyl-record')].every(el => el.getAttribute('data-playing') === 'false')).toBe(true)
    expect([...container.querySelectorAll('img')].every(el => el.getAttribute('src') === '/second.jpg')).toBe(true)
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(container.querySelector('#vinyl-player')).toBeNull()
    expect(document.activeElement).toBe(getElement('button[aria-label="Открыть виниловый плеер"]'))
})

it('exposes stop, visible time and returns focus to the text vinyl trigger', () => {
    const stop = vi.fn()
    vi.mocked(usePlayer).mockReturnValue({
        state: { ...initialPlayerState, currentTime:65, duration:180, status:'paused',
            currentTrack:{id:'track', title:'Track', artist:'Artist'} as Track },
        stop, play:vi.fn(), pause:vi.fn(), playTrack:vi.fn(), seek:vi.fn(), setVolume:vi.fn(),
        playNext:vi.fn(), playPrevious:vi.fn(), addToQueue:vi.fn(), removeFromQueue:vi.fn(),
        clearQueue:vi.fn(), clearPreviousTracks:vi.fn(), clearUpcomingTracks:vi.fn(),
    })
    render(<PlayerBar />)
    expect(getElement('[role="timer"]').textContent).toBe('1:05 / 3:00')
    const trigger = [...container.querySelectorAll('button')].find(button => button.textContent === 'Показать винил')!
    click(trigger)
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'})))
    expect(document.activeElement).toBe(trigger)
    click(trigger)
    const close = [...container.querySelectorAll('button')].find(button => button.textContent === 'Свернуть плеер')!
    click(close)
    expect(document.activeElement).toBe(trigger)
    click(trigger)
    click(getElement('button[aria-label="Стоп: остановить и очистить очередь"]'))
    expect(stop).toHaveBeenCalledTimes(1)
    expect(container.querySelector('#vinyl-player')).toBeNull()
})


it('starts a prepared queue with the main play button', () => {
    const playNext = vi.fn()
    vi.mocked(usePlayer).mockReturnValue({
        state: { ...initialPlayerState, queue:{currentIndex:-1, entries:[{id:'entry',track:{id:'track',title:'Queued'} as Track}]} },
        playNext, stop:vi.fn(), play:vi.fn(), pause:vi.fn(), playTrack:vi.fn(), seek:vi.fn(), setVolume:vi.fn(),
        playPrevious:vi.fn(), addToQueue:vi.fn(), removeFromQueue:vi.fn(), clearQueue:vi.fn(),
        clearPreviousTracks:vi.fn(), clearUpcomingTracks:vi.fn(),
    })
    render(<PlayerBar />)
    const play = getElement<HTMLButtonElement>('button[aria-label="Воспроизвести"]')
    expect(play.disabled).toBe(false)
    click(play)
    expect(playNext).toHaveBeenCalledTimes(1)
})

it('resizes the vinyl, enters ambient mode and returns to the expanded view with Escape', () => {
    vi.stubGlobal('innerWidth', 1440)
    vi.stubGlobal('innerHeight', 1000)
    const pause = vi.fn()
    vi.mocked(usePlayer).mockReturnValue({
        state: { ...initialPlayerState, status: 'playing',
            currentTrack: { id: 'track', title: 'Track', artist: 'Artist' } as Track },
        stop: vi.fn(), play: vi.fn(), pause, playTrack: vi.fn(), seek: vi.fn(), setVolume: vi.fn(),
        playNext: vi.fn(), playPrevious: vi.fn(), addToQueue: vi.fn(), removeFromQueue: vi.fn(),
        clearQueue: vi.fn(), clearPreviousTracks: vi.fn(), clearUpcomingTracks: vi.fn(),
    })
    render(<PlayerBar />)
    click(getElement('button[aria-label="Открыть виниловый плеер"]'))
    const bar = getElement<HTMLDivElement>('.player-bar')
    expect(bar.classList.contains('player-bar--expanded')).toBe(true)
    changeRange(getElement<HTMLInputElement>('#vinyl-size'), 520)
    expect(bar.style.getPropertyValue('--vinyl-requested-size')).toBe('520px')
    click(getElement('button[aria-label="Уменьшить винил"]'))
    expect(bar.style.getPropertyValue('--vinyl-requested-size')).toBe('500px')
    click(getElement('button[aria-label="Увеличить винил"]'))
    expect(bar.style.getPropertyValue('--vinyl-requested-size')).toBe('520px')
    click(getElement('button[aria-label="Стандартный размер винила"]'))
    expect(bar.style.getPropertyValue('--vinyl-requested-size')).toBe('340px')
    const grip = getElement('.vinyl-resize-grip')
    act(() => grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })))
    expect(bar.style.getPropertyValue('--vinyl-requested-size')).toBe('360px')
    act(() => grip.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, isPrimary: true, clientY: 200, button: 0, bubbles: true })))
    act(() => grip.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, isPrimary: true, clientY: 120, bubbles: true })))
    expect(bar.style.getPropertyValue('--vinyl-requested-size')).toBe('440px')
    act(() => grip.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, isPrimary: true, bubbles: true })))
    vi.stubGlobal('innerHeight', 500)
    act(() => window.dispatchEvent(new Event('resize')))
    expect(getElement<HTMLInputElement>('#vinyl-size').max).toBe('180')
    expect(bar.style.getPropertyValue('--vinyl-requested-size')).toBe('180px')
    vi.stubGlobal('innerHeight', 1000)
    act(() => window.dispatchEvent(new Event('resize')))
    expect(bar.style.getPropertyValue('--vinyl-requested-size')).toBe('440px')
    const ambient = getElement<HTMLButtonElement>('.vinyl-player__view-actions [aria-pressed]')
    click(ambient)
    expect(bar.classList.contains('player-bar--ambient')).toBe(true)
    expect(ambient.getAttribute('aria-pressed')).toBe('true')
    click(getElement('button[aria-label="Пауза"]'))
    expect(pause).toHaveBeenCalledOnce()
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(bar.classList.contains('player-bar--ambient')).toBe(false)
    expect(container.querySelector('#vinyl-player')).not.toBeNull()
    expect(document.activeElement).toBe(ambient)
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(container.querySelector('#vinyl-player')).toBeNull()
})
