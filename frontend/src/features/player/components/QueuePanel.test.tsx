// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Track } from '../../../api'

import { createEmptyQueue, createQueue, moveNext } from '../queue'

import type { PlaybackQueue } from '../queue'

import { QueuePanel } from './QueuePanel'

const track: Track = {
    id: 'track-1',
    title: 'First track',
    artist: 'First artist',
    album: 'Test album',
    genre: 'rock',
    duration_ms: 120_000,
    cover_url: null,
    attribution: {
        creator: 'First artist',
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

const thirdTrack: Track = {
    ...track,
    id: 'track-3',
    title: 'Third track',
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
    vi.stubGlobal(
        'IS_REACT_ACT_ENVIRONMENT',
        true,
    )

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

function renderQueue(queue: PlaybackQueue) {
    const onClose = vi.fn()
    const onRemove = vi.fn()
    const onClear = vi.fn()
    const onClearPrevious = vi.fn()
    const onClearUpcoming = vi.fn()

    act(() => {
        root.render(
            <QueuePanel
                queue={queue}
                onClose={onClose}
                onRemove={onRemove}
                onClear={onClear}
                onClearPrevious={onClearPrevious}
                onClearUpcoming={onClearUpcoming}
            />,
        )
    })

    return {
        onClose,
        onRemove,
        onClear,
        onClearPrevious,
        onClearUpcoming,
    }
}

function click(selector: string): void {
    const element =
        container.querySelector<HTMLButtonElement>(
            selector,
        )

    if (!element) {
        throw new Error(
            `Element not found: ${selector}`,
        )
    }

    act(() => {
        element.click()
    })
}

describe('QueuePanel', () => {
    it('shows an empty queue', () => {
        renderQueue(createEmptyQueue())

        expect(container.textContent).toContain(
            'Очередь пока пуста',
        )
    })

    it('shows queued tracks', () => {
        renderQueue(
            createQueue([track, secondTrack]),
        )

        expect(container.textContent).toContain(
            track.title,
        )

        expect(container.textContent).toContain(
            secondTrack.title,
        )
    })

    it('highlights the current track', () => {
        renderQueue(
            moveNext(
                createQueue([
                    track,
                    secondTrack,
                ]),
            ),
        )

        const current = container.querySelector(
            '.player-queue__item--current',
        )

        expect(current?.textContent).toContain(
            secondTrack.title,
        )

        expect(
            current?.getAttribute('aria-current'),
        ).toBe('true')
    })

    it('shows previous and next tracks', () => {
        renderQueue(
            moveNext(
                createQueue([
                    track,
                    secondTrack,
                    thirdTrack,
                ]),
            ),
        )

        expect(container.textContent).toContain(
            'Предыдущие треки',
        )

        expect(container.textContent).toContain(
            'Далее',
        )

        expect(
            container.querySelectorAll(
                '.player-queue__item',
            ),
        ).toHaveLength(3)
    })

    it('removes a selected queue entry', () => {
        const queue = createQueue([
            track,
            secondTrack,
        ])

        const { onRemove } = renderQueue(queue)

        click(
            '[aria-label="Удалить Second track из очереди"]',
        )

        expect(onRemove).toHaveBeenCalledWith(
            queue.entries[1]?.id,
        )

        expect(onRemove).toHaveBeenCalledTimes(1)
    })

    it('allows removing the current entry', () => {
        const queue = createQueue([track])

        const { onRemove } = renderQueue(queue)

        click(
            '[aria-label="Удалить First track из очереди"]',
        )

        expect(onRemove).toHaveBeenCalledWith(
            queue.entries[0]?.id,
        )
    })

    it('clears the queue', () => {
        const { onClear } = renderQueue(
            createQueue([track]),
        )

        click('[aria-label="Очистить очередь"]')

        expect(onClear).toHaveBeenCalledTimes(1)
    })

    it('closes the queue panel', () => {
        const { onClose } = renderQueue(
            createEmptyQueue(),
        )

        click('[aria-label="Закрыть очередь"]')

        expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('shows a placeholder without a cover', () => {
        renderQueue(createQueue([track]))

        expect(
            container.querySelector(
                '.player-queue__placeholder',
            ),
        ).not.toBeNull()
    })

    it('renders duplicate tracks as separate entries', () => {
        renderQueue(
            createQueue([track, track]),
        )

        expect(
            container.querySelectorAll(
                '.player-queue__item',
            ),
        ).toHaveLength(2)
    })

    it('clears all previous tracks', () => {
        const queue = moveNext(
            createQueue([
                track,
                secondTrack,
                thirdTrack,
            ]),
        )

        const { onClearPrevious } = renderQueue(queue)

        click(
            '[aria-label="Удалить все предыдущие треки"]',
        )

        expect(
            onClearPrevious,
        ).toHaveBeenCalledTimes(1)
    })

    it('clears all upcoming tracks', () => {
        const queue = createQueue([
            track,
            secondTrack,
        ])

        const { onClearUpcoming } = renderQueue(queue)

        click(
            '[aria-label="Удалить все следующие треки"]',
        )

        expect(
            onClearUpcoming,
        ).toHaveBeenCalledTimes(1)
    })

    it('hides the previous clear button without previous tracks', () => {
        renderQueue(createQueue([track]))

        expect(
            container.querySelector(
                '[aria-label="Удалить все предыдущие треки"]',
            ),
        ).toBeNull()
    })

    it('hides the upcoming clear button without upcoming tracks', () => {
        renderQueue(createQueue([track]))

        expect(
            container.querySelector(
                '[aria-label="Удалить все следующие треки"]',
            ),
        ).toBeNull()
    })

    it('hides the clear all button for an empty queue', () => {
        renderQueue(createEmptyQueue())

        expect(
            container.querySelector(
                '[aria-label="Очистить очередь"]',
            ),
        ).toBeNull()
    })
})