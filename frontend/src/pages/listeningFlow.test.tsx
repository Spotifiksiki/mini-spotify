// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../api')>()
    const { createMockApi } = await import('../api/mocks/mockApi')
    return { ...actual, api: createMockApi({ latencyMs: 0 }) }
})

import { api, session } from '../api'
import { DEMO_CREDENTIALS, MOCK_TRACKS } from '../api/mocks/data'
import { PlayerProvider } from '../features/player/PlayerProvider'
import { usePlayer } from '../features/player/usePlayer'
import type { PlayerContextValue } from '../features/player/types'
import HistoryPage from './HistoryPage'

describe('listening flow with mock API', () => {
let player: PlayerContextValue

function Consumer() {
    player = usePlayer()
    return null
}

async function settle() {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10))
    })
}

it('shows a real mock history entry after the player records played ranges', async () => {
    const track = MOCK_TRACKS[0]!
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root: Root = createRoot(container)
    const record = vi.spyOn(api, 'recordListeningEvent')
    try {
        await api.loginUser(DEMO_CREDENTIALS)
        await act(async () => {
            root.render(
                <PlayerProvider resolveAudioSource={async () => ({ url: '/test-tone.wav', expiresAt: null })}>
                    <Consumer />
                    <HistoryPage />
                </PlayerProvider>,
            )
        })
        await settle()
        expect(container.textContent).toContain('пока пуста')

        const audio = container.querySelector('audio')!
        Object.defineProperty(audio, 'played', {
            configurable: true,
            value: { length: 1, start: () => 0, end: () => 30 } satisfies TimeRanges,
        })
        await act(async () => { await player.playTrack(track) })
        await act(async () => { player.stop() })
        await settle()
        await settle()

        expect(record).toHaveBeenCalledTimes(1)
        expect(record.mock.calls[0]![0]).toMatchObject({
            track_id: track.id,
            played_ms: 30000,
            event_type: 'listened',
        })
        expect(container.textContent).toContain(track.title)
        expect(container.textContent).toContain(track.artist)
        expect(container.textContent).toContain('Прослушано')
    } finally {
        await act(async () => { root.unmount() })
        session.clear()
        container.remove()
        record.mockRestore()
    }
})

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined)
    localStorage.clear()
    session.clear()
})

afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})
})
