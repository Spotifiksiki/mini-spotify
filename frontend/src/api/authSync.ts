import { session, type SessionSnapshot } from './session'

const AUTH_LOCK_NAME = 'mini-spotify-auth'
const AUTH_CHANNEL_NAME = 'mini-spotify-auth'

export type AuthSyncEvent =
    | {
        type: 'LOGIN'
        session: SessionSnapshot
    }
    | {
        type: 'TOKEN_UPDATED'
        session: SessionSnapshot
    }
    | {
        type: 'LOGOUT'
        generation: string | null
    }
    | {
        type: 'SESSION_EXPIRED'
        generation: string | null
    }

let channel: BroadcastChannel | null = null

export function isSessionSnapshot(
    value: unknown,
): value is SessionSnapshot {
    if (typeof value !== 'object' || value === null) {
        return false
    }

    const snapshot = value as Partial<SessionSnapshot>

    return (
        typeof snapshot.accessToken === 'string' &&
        snapshot.accessToken.length > 0 &&
        typeof snapshot.expiresAt === 'number' &&
        Number.isFinite(snapshot.expiresAt) &&
        snapshot.expiresAt > Date.now() &&
        typeof snapshot.generation === 'string' &&
        snapshot.generation.length > 0
    )
}

export function applyAuthEvent(value: unknown): void {
    if (typeof value !== 'object' || value === null) {
        return
    }

    const event = value as Partial<AuthSyncEvent>

    switch (event.type) {
        case 'LOGIN': {
            if (isSessionSnapshot(event.session)) {
                session.applySnapshot(event.session)
            }

            break
        }

        case 'TOKEN_UPDATED': {
            if (!isSessionSnapshot(event.session)) {
                return
            }

            const current = session.getSnapshot()

            if (
                current.generation === event.session.generation &&
                event.session.expiresAt > current.expiresAt
            ) {
                session.applySnapshot(event.session)
            }

            break
        }

        case 'LOGOUT':
        case 'SESSION_EXPIRED': {
            if (
                typeof event.generation === 'string' &&
                event.generation === session.getGeneration()
            ) {
                session.expire()
            }

            break
        }
    }
}

export function startAuthSync(): void {
    if (
        channel !== null ||
        typeof BroadcastChannel === 'undefined'
    ) {
        return
    }

    try {
        channel = new BroadcastChannel(AUTH_CHANNEL_NAME)

        channel.onmessage = (event: MessageEvent<unknown>) => {
            applyAuthEvent(event.data)
        }
    } catch {
        channel = null
    }
}

export function stopAuthSync(): void {
    channel?.close()
    channel = null
}

export function publishAuthEvent(event: AuthSyncEvent): void {
    channel?.postMessage(event)
}

export async function withAuthLock<T>(
    operation: () => Promise<T>,
): Promise<T> {
    if (
        typeof navigator === 'undefined' ||
        !navigator.locks
    ) {
        return operation()
    }

    return navigator.locks.request(
        AUTH_LOCK_NAME,
        operation,
    )
}