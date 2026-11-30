
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { session } from './session'

import { startTokenRefreshScheduler } from './tokenRefreshScheduler'

const tokens = {
    access_token: 'access-token',
    expires_in: 28800,
}

let stop: (() => void) | undefined

beforeEach(() => {
    vi.useFakeTimers()
    session.clear()
})

afterEach(() => {
    stop?.()
    stop = undefined

    session.clear()

    vi.useRealTimers()
})

describe('tokenRefreshScheduler', () => {
    it('обновляет токен за пять минут до истечения', async () => {
        session.setSession(tokens)

        const refresh = vi.fn(async () => {
            session.setSession(tokens)
        })

        stop = startTokenRefreshScheduler(refresh)

        await vi.advanceTimersByTimeAsync(
            28500000 - 1,
        )

        expect(refresh).not.toHaveBeenCalled()

        await vi.advanceTimersByTimeAsync(1)

        expect(refresh).toHaveBeenCalledTimes(1)
    })

    it('отменяет таймер после очистки сессии', async () => {
        session.setSession(tokens)

        const refresh = vi.fn(async () => undefined)

        stop = startTokenRefreshScheduler(refresh)

        session.clear()

        await vi.advanceTimersByTimeAsync(28800000)

        expect(refresh).not.toHaveBeenCalled()
    })

    it('не обновляет токен без авторизации', async () => {
        const refresh = vi.fn(async () => undefined)

        stop = startTokenRefreshScheduler(refresh)

        await vi.advanceTimersByTimeAsync(28800000)

        expect(refresh).not.toHaveBeenCalled()
    })

    it('повторяет попытку после временной ошибки', async () => {
        session.setSession(tokens)

        const refresh = vi.fn()
            .mockRejectedValueOnce(new Error('offline'))
            .mockImplementationOnce(async () => {
                session.setSession(tokens)
            })

        stop = startTokenRefreshScheduler(refresh)

        await vi.advanceTimersByTimeAsync(28500000)

        expect(refresh).toHaveBeenCalledTimes(1)

        await vi.advanceTimersByTimeAsync(30000)

        expect(refresh).toHaveBeenCalledTimes(2)
    })
})
