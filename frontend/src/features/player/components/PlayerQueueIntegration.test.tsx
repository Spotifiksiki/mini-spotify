// @vitest-environment jsdom

import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Track } from '../../../api'

import { PlayerProvider } from '../PlayerProvider'
import { usePlayer } from '../usePlayer'

import type { PlayerContextValue } from '../types'

import { PlayerBar } from './PlayerBar'

const track: Track = {
    id: 'track-1',
    title: 'First track',
    artist: 'Test artist',
    album: 'Test album',
    genre: 'rock',
    duration_ms: 120_000,
    cover_url: null,
    attribution: {
        creator: 'Test artist',
        source_url: 'https://example.com',
        license: 'CC BY 4.0',
        license_url:
            'https://creativecommons.org/licenses/by/4.0/',
    },
}

const secondTrack: Track = {
    ...track,
    id: 'track-2',
    title: 'Second track',
}

let container: HTMLDivElement
let root: Root
let player: PlayerContextValue

function Probe() {
    const context = usePlayer()

    useEffect(() => {
        player = context
    }, [context])

    return null
}
beforeEach(() => {
    vi.stubGlobal(
        'IS_REACT_ACT_ENVIRONMENT',
        true,
    )

    container = document.createElement('div')
    document.body.appendChild(container)

    root = createRoot(container)

    vi.spyOn(
        HTMLMediaElement.prototype,
        'play',
    ).mockResolvedValue(undefined)

    vi.spyOn(
        HTMLMediaElement.prototype,
        'pause',
    ).mockImplementation(() => undefined)

    vi.spyOn(
        HTMLMediaElement.prototype,
        'load',
    ).mockImplementation(() => undefined)
})

afterEach(async () => {
    await act(async () => {
        root.unmount()
    })

    container.remove()

    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

async function renderPlayer() {
    await act(async () => {
        root.render(
            <PlayerProvider
                resolveAudioSource={async () => ({
                    url: '/audio/test-tone.wav',
                    expiresAt: null,
                })}
            >
                <Probe />
                <PlayerBar />
            </PlayerProvider>,
        )
    })
}

function getButton(label: string) {
    const button =
        container.querySelector<HTMLButtonElement>(
            `[aria-label="${label}"]`,
        )

    if (!button) {
        throw new Error(
            `Button not found: ${label}`,
        )
    }

    return button
}

async function click(label: string) {
    await act(async () => {
        getButton(label).click()
    })
}

describe('Player queue integration', () => {
    it('opens and closes the queue panel', async () => {
        await renderPlayer()

        expect(
            container.querySelector('.player-queue'),
        ).toBeNull()

        await click('Открыть очередь')

        expect(
            container.querySelector('.player-queue'),
        ).not.toBeNull()

        await click('Закрыть очередь')

        expect(
            container.querySelector('.player-queue'),
        ).toBeNull()
    })

    it('closes the queue with Escape', async () => {
        await renderPlayer()

        await click('Открыть очередь')

        await act(async () => {
            document.dispatchEvent(
                new KeyboardEvent('keydown', {
                    key: 'Escape',
                }),
            )
        })

        expect(
            container.querySelector('.player-queue'),
        ).toBeNull()
    })

    it('disables navigation for an empty queue', async () => {
        await renderPlayer()

        expect(
            getButton('Предыдущий трек').disabled,
        ).toBe(true)

        expect(
            getButton('Следующий трек').disabled,
        ).toBe(true)
    })

    it('switches tracks using queue controls', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
            player.addToQueue(secondTrack)
        })

        expect(
            getButton('Следующий трек').disabled,
        ).toBe(false)

        await click('Следующий трек')

        expect(player.state.currentTrack).toEqual(
            secondTrack,
        )

        expect(
            getButton('Следующий трек').disabled,
        ).toBe(true)

        await click('Предыдущий трек')

        expect(player.state.currentTrack).toEqual(
            track,
        )

        expect(
            container.querySelectorAll('audio'),
        ).toHaveLength(1)
    })

    it('removes a track using the queue panel', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
            player.addToQueue(secondTrack)
        })

        await click('Открыть очередь')

        await click(
            'Удалить Second track из очереди',
        )

        expect(
            player.state.queue.entries,
        ).toHaveLength(1)

        expect(player.state.currentTrack).toEqual(
            track,
        )

        expect(
            getButton('Следующий трек').disabled,
        ).toBe(true)
    })

    it('clears previous tracks using the section button', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(
                secondTrack,
                [track, secondTrack],
            )
        })

        await click('Открыть очередь')

        await click(
            'Удалить все предыдущие треки',
        )

        expect(
            player.state.queue.entries,
        ).toHaveLength(1)

        expect(
            player.state.currentTrack,
        ).toEqual(secondTrack)

        expect(player.state.status).toBe('playing')

        expect(
            getButton('Предыдущий трек').disabled,
        ).toBe(true)
    })

    it('clears upcoming tracks using the section button', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(
                track,
                [track, secondTrack],
            )
        })

        await click('Открыть очередь')

        await click(
            'Удалить все следующие треки',
        )

        expect(
            player.state.queue.entries,
        ).toHaveLength(1)

        expect(
            player.state.currentTrack,
        ).toEqual(track)

        expect(player.state.status).toBe('playing')

        expect(
            getButton('Следующий трек').disabled,
        ).toBe(true)
    })

    it('clears the entire queue using the header button', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(
                track,
                [track, secondTrack],
            )
        })

        await click('Открыть очередь')

        await click('Очистить очередь')

        expect(
            player.state.queue.entries,
        ).toHaveLength(0)

        expect(
            player.state.currentTrack,
        ).toBeNull()

        expect(player.state.status).toBe('idle')

        expect(container.textContent).toContain(
            'Очередь пока пуста',
        )
    })
})