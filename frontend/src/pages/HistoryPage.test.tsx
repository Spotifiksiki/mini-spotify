// @vitest-environment jsdom
import { PlayerProvider } from '../features/player'

import { act } from 'react'

import { createRoot, type Root } from 'react-dom/client'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, session } from '../api'

import type { ListeningEvent } from '../api'

import { MOCK_TRACKS } from '../api/mocks/data'

import { loadListeningHistory } from '../features/history/historyService'

import type { HistoryEntry, HistoryPageData } from '../features/history/historyService'

import { notifyListeningHistoryUpdated } from '../features/player/analytics/listeningHistoryUpdates'

import HistoryPage from './HistoryPage'

vi.mock('../features/history/historyService', () => ({
    loadListeningHistory: vi.fn(),
}))

const load = vi.mocked(loadListeningHistory)

const track = MOCK_TRACKS[0]!

function createEntry(
    overrides: Partial<ListeningEvent> = {},
): HistoryEntry {
    return {
        track,
        event: {
            id: crypto.randomUUID(),
            client_event_id: crypto.randomUUID(),
            track_id: track.id,
            event_type: 'listened',
            played_ms: 20000,
            position_ms: 20000,
            listen_ratio: 0.2,
            occurred_at: '2026-12-14T12:00:00Z',
            ...overrides,
        },
    }
}

function createPage(
    items: HistoryEntry[] = [],
    page = 1,
    total = items.length,
): HistoryPageData {
    return {
        items,
        page,
        page_size: 20,
        total,
    }
}

function deferred<T>() {
    let resolve!: (value: T) => void

    const promise = new Promise<T>((callback) => {
        resolve = callback
    })

    return {
        promise,
        resolve,
    }
}

describe('HistoryPage', () => {
    let container: HTMLDivElement
    let root: Root

    beforeEach(() => {
        vi.stubGlobal(
            'IS_REACT_ACT_ENVIRONMENT',
            true,
        )

        load.mockReset()

        session.setSession({
            access_token: 'token-a',
            expires_in: 28800,
        }, true)

        container = document.createElement('div')
        document.body.appendChild(container)

        root = createRoot(container)
    })

    afterEach(async () => {
        await act(async () => {
            root.unmount()
        })

        container.remove()

        session.clear()

        vi.unstubAllGlobals()
    })

    async function renderPage(): Promise<void> {
        await act(async () => {
            root.render(<PlayerProvider><HistoryPage /></PlayerProvider>)
        })
    }

    function getButton(text: string): HTMLButtonElement {
        const button = Array.from(
            container.querySelectorAll('button'),
        ).find(
            (element) => element.textContent === text,
        )

        if (!button) {
            throw new Error(`Button not found: ${text}`)
        }

        return button
    }

    async function clickButton(text: string): Promise<void> {
        await act(async () => {
            getButton(text).click()
        })
    }

    it('shows loading state', async () => {
        const request = deferred<HistoryPageData>()

        load.mockReturnValue(request.promise)

        await renderPage()

        expect(container.textContent)
            .toContain('Загрузка истории...')
    })

    it('shows empty history', async () => {
        load.mockResolvedValue(createPage())

        await renderPage()

        expect(container.textContent)
            .toContain('История прослушивания')

        expect(container.textContent)
            .toContain('пока пуста')
    })

    it('shows history entries', async () => {
        load.mockResolvedValue(
            createPage([createEntry()]),
        )

        await renderPage()

        expect(container.textContent)
            .toContain(track.title)

        expect(container.textContent)
            .toContain(track.artist)

        expect(container.textContent)
            .toContain('20%')
    })

    it('shows listening event statuses', async () => {
        load.mockResolvedValue(
            createPage([
                createEntry({
                    event_type: 'skipped',
                }),
                createEntry({
                    event_type: 'listened',
                }),
                createEntry({
                    event_type: 'completed',
                }),
            ]),
        )

        await renderPage()

        expect(container.textContent)
            .toContain('Пропущено')

        expect(container.textContent)
            .toContain('Прослушано')

        expect(container.textContent)
            .toContain('Завершено')
    })

    it('shows error state', async () => {
        load.mockRejectedValue(
            new ApiError({
                kind: 'network',
                message: 'Ошибка загрузки',
            }),
        )

        await renderPage()

        expect(
            container.querySelector('[role="alert"]')
                ?.textContent,
        ).toContain('Ошибка загрузки')
    })

    it('allows retry after an error', async () => {
        load
            .mockRejectedValueOnce(
                new ApiError({
                    kind: 'network',
                    message: 'Ошибка загрузки',
                }),
            )
            .mockResolvedValueOnce(
                createPage([createEntry()]),
            )

        await renderPage()

        await clickButton('Повторить')

        expect(load).toHaveBeenCalledTimes(2)

        expect(container.textContent)
            .toContain(track.title)
    })

    it('loads the next page', async () => {
        load
            .mockResolvedValueOnce(
                createPage([createEntry()], 1, 40),
            )
            .mockResolvedValueOnce(
                createPage([createEntry()], 2, 40),
            )

        await renderPage()

        await clickButton('Далее')

        expect(load).toHaveBeenLastCalledWith(
            {
                page: 2,
                page_size: 20,
            },
            session.getGeneration(),
        )

        expect(container.textContent)
            .toContain('Страница 2 из 2')
    })

    it('loads the previous page', async () => {
        load
            .mockResolvedValueOnce(
                createPage([createEntry()], 1, 40),
            )
            .mockResolvedValueOnce(
                createPage([createEntry()], 2, 40),
            )
            .mockResolvedValueOnce(
                createPage([createEntry()], 1, 40),
            )

        await renderPage()

        await clickButton('Далее')
        await clickButton('Назад')

        expect(load).toHaveBeenLastCalledWith(
            {
                page: 1,
                page_size: 20,
            },
            session.getGeneration(),
        )
    })

    it('disables pagination at boundaries', async () => {
        load
            .mockResolvedValueOnce(
                createPage([createEntry()], 1, 40),
            )
            .mockResolvedValueOnce(
                createPage([createEntry()], 2, 40),
            )

        await renderPage()

        expect(getButton('Назад').disabled)
            .toBe(true)

        expect(getButton('Далее').disabled)
            .toBe(false)

        await clickButton('Далее')

        expect(getButton('Назад').disabled)
            .toBe(false)

        expect(getButton('Далее').disabled)
            .toBe(true)
    })

    it('reloads history after a listening event', async () => {
        load
            .mockResolvedValueOnce(createPage())
            .mockResolvedValueOnce(
                createPage([createEntry()]),
            )

        await renderPage()

        await act(async () => {
            notifyListeningHistoryUpdated()
        })

        expect(load).toHaveBeenCalledTimes(2)

        expect(container.textContent)
            .toContain(track.title)
    })

    it('keeps the current page when a listening event triggers a reload', async () => {
        load
            .mockResolvedValueOnce(createPage([createEntry()], 1, 40))
            .mockResolvedValueOnce(createPage([createEntry()], 2, 40))
            .mockResolvedValueOnce(createPage([createEntry()], 2, 41))

        await renderPage()
        await clickButton('Далее')
        await act(async () => { notifyListeningHistoryUpdated() })

        expect(load).toHaveBeenLastCalledWith(
            { page: 2, page_size: 20 },
            session.getGeneration(),
        )
        expect(container.textContent).toContain('Страница 2 из 3')
    })

    it('unsubscribes from listening updates after leaving the page', async () => {
        load.mockResolvedValue(createPage())
        await renderPage()
        await act(async () => { root.render(<div />) })
        await act(async () => { notifyListeningHistoryUpdated() })
        expect(load).toHaveBeenCalledTimes(1)
    })

    it('ignores stale history responses', async () => {
        const oldRequest = deferred<HistoryPageData>()

        load
            .mockReturnValueOnce(oldRequest.promise)
            .mockResolvedValueOnce(createPage())

        await renderPage()

        await act(async () => {
            notifyListeningHistoryUpdated()
        })

        await act(async () => {
            oldRequest.resolve(
                createPage([createEntry()]),
            )
        })

        expect(container.textContent)
            .toContain('пока пуста')

        expect(container.textContent)
            .not.toContain(track.title)
    })

    it('does not display another user history', async () => {
        load
            .mockResolvedValueOnce(
                createPage([createEntry()]),
            )
            .mockResolvedValueOnce(createPage())

        await renderPage()

        expect(container.textContent)
            .toContain(track.title)

        await act(async () => {
            session.clear()

            session.setSession({
                access_token: 'token-b',
                expires_in: 28800,
            }, true)
        })

        expect(container.textContent)
            .not.toContain(track.title)

        expect(container.textContent)
            .toContain('пока пуста')
    })

    it('ignores pending requests from a previous account', async () => {
        const oldRequest = deferred<HistoryPageData>()

        load
            .mockReturnValueOnce(oldRequest.promise)
            .mockResolvedValueOnce(createPage())

        await renderPage()

        await act(async () => {
            session.clear()

            session.setSession({
                access_token: 'token-b',
                expires_in: 28800,
            }, true)
        })

        await act(async () => {
            oldRequest.resolve(
                createPage([createEntry()]),
            )
        })

        expect(container.textContent)
            .not.toContain(track.title)

        expect(container.textContent)
            .toContain('пока пуста')
    })

    it('clears history after logout', async () => {
        load.mockResolvedValue(
            createPage([createEntry()]),
        )

        await renderPage()

        await act(async () => {
            session.clear()
        })

        expect(container.textContent).toBe('')
    })
})
