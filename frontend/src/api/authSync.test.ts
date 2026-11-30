
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { applyAuthEvent, isSessionSnapshot, withAuthLock } from './authSync'

import { session, type SessionSnapshot } from './session'

function snapshot(accessToken = 'access-token', generation = 'session-1',): SessionSnapshot {
    return {
        accessToken,
        generation,
        expiresAt: Date.now() + 28800000,
    }
}

beforeEach(() => {
    session.clear()
})

afterEach(() => {
    session.clear()
    vi.unstubAllGlobals()
})

describe('authSync', () => {
    it('принимает корректное состояние сессии', () => {
        expect(isSessionSnapshot(snapshot())).toBe(true)
    })

    it('отклоняет некорректные сообщения', () => {
        expect(isSessionSnapshot(null)).toBe(false)
        expect(isSessionSnapshot({})).toBe(false)

        expect(isSessionSnapshot({
            ...snapshot(),
            expiresAt: 0,
        })).toBe(false)
    })

    it('восстанавливает сессию после LOGIN', () => {
        applyAuthEvent({
            type: 'LOGIN',
            session: snapshot(),
        })

        expect(session.getToken()).toBe('access-token')
        expect(session.getGeneration()).toBe('session-1')
    })

    it('обновляет токен текущей сессии', () => {
        const initial = snapshot('old')

        session.applySnapshot(initial)

        applyAuthEvent({
            type: 'TOKEN_UPDATED',
            session: {
                ...initial,
                accessToken: 'new',
                expiresAt: initial.expiresAt + 1000,
            },
        })

        expect(session.getToken()).toBe('new')
    })

    it('игнорирует токен предыдущей сессии', () => {
        session.applySnapshot(snapshot('new', 'session-2'))

        applyAuthEvent({
            type: 'TOKEN_UPDATED',
            session: snapshot('old', 'session-1'),
        })

        expect(session.getToken()).toBe('new')
    })

    it('очищает сессию после LOGOUT', () => {
        session.applySnapshot(snapshot())

        applyAuthEvent({
            type: 'LOGOUT',
            generation: 'session-1',
        })

        expect(session.getToken()).toBeNull()
    })

    it('игнорирует logout предыдущей сессии', () => {
        session.applySnapshot(snapshot('new', 'session-2'))

        applyAuthEvent({
            type: 'LOGOUT',
            generation: 'session-1',
        })

        expect(session.getToken()).toBe('new')
    })

    it('выполняет операцию без Web Locks', async () => {
        vi.stubGlobal('navigator', {})

        const operation = vi.fn(async () => 'result')

        await expect(
            withAuthLock(operation),
        ).resolves.toBe('result')

        expect(operation).toHaveBeenCalledTimes(1)
    })

    it('использует Web Locks при наличии API', async () => {
        const operation = vi.fn(async () => 'result')

        const request = vi.fn(
            async (
                _name: string,
                callback: () => Promise<string>,
            ) => callback(),
        )

        vi.stubGlobal('navigator', {
            locks: { request },
        })

        await expect(
            withAuthLock(operation),
        ).resolves.toBe('result')

        expect(request).toHaveBeenCalledWith(
            'mini-spotify-auth',
            operation,
        )
    })
})
