import { afterEach, describe, expect, it, vi } from 'vitest'

import { session } from './session'

describe('session generation', () => {
    afterEach(() => {
        session.clear()
    })

    it('changes generation on login', () => {
        const previous = session.getGeneration()

        session.setSession({
            access_token: 'token-a',
            expires_in: 28800,
        }, true)

        expect(session.getGeneration())
            .toBeGreaterThan(previous)
    })

    it('preserves generation during token refresh', () => {
        session.setSession({
            access_token: 'token-a',
            expires_in: 28800,
        }, true)

        const generation = session.getGeneration()

        session.setSession({
            access_token: 'refreshed-token',
            expires_in: 28800,
        })

        expect(session.getGeneration())
            .toBe(generation)

        expect(session.getToken())
            .toBe('refreshed-token')
    })

    it('changes generation on logout', () => {
        session.setSession({
            access_token: 'token-a',
            expires_in: 28800,
        }, true)

        const generation = session.getGeneration()

        session.clear()

        expect(session.getGeneration())
            .toBeGreaterThan(generation)

        expect(session.getToken()).toBeNull()
    })

    it('changes generation when another user logs in', () => {
        session.setSession({
            access_token: 'token-a',
            expires_in: 28800,
        }, true)

        const generation = session.getGeneration()

        session.setSession({
            access_token: 'token-b',
            expires_in: 28800,
        }, true)

        expect(session.getGeneration())
            .toBeGreaterThan(generation)
    })

    it('changes generation after expiration', () => {
        session.setSession({
            access_token: 'token-a',
            expires_in: 28800,
        }, true)

        const generation = session.getGeneration()

        session.expire()

        expect(session.getGeneration())
            .toBeGreaterThan(generation)
    })

    it('notifies subscribers about session changes', () => {
        const listener = vi.fn()

        const unsubscribe = session.subscribe(listener)

        session.setSession({
            access_token: 'token-a',
            expires_in: 28800,
        }, true)

        expect(listener).toHaveBeenCalledTimes(1)

        session.clear()

        expect(listener).toHaveBeenCalledTimes(2)

        unsubscribe()

        session.clear()

        expect(listener).toHaveBeenCalledTimes(2)
    })
})