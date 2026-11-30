import { createHttpApi, type ApiClient } from './client'
import { isApiError, toApiError, type ApiError } from './errors'
import { createMockApi } from './mocks/mockApi'
import { session } from './session'
import { startTokenRefreshScheduler } from './tokenRefreshScheduler'
import { startAuthSync, stopAuthSync } from './authSync'

const useMocks = import.meta.env.VITE_USE_MOCKS === 'true'

export const api: ApiClient = useMocks
    ? createMockApi()
    : createHttpApi(import.meta.env.VITE_API_BASE_URL ?? '/api/v1')

export function startAuthLifecycle(): () => void {
    if (useMocks) {
        return () => undefined
    }

    startAuthSync()

    const stopScheduler = startTokenRefreshScheduler(
        () => api.refreshAccessToken(),
    )

    return () => {
        stopScheduler()
        stopAuthSync()
    }
}

export type RestoreSessionResult =
    | { status: 'authenticated' }
    | { status: 'anonymous' }
    | { status: 'error'; error: ApiError }

let restoring: Promise<RestoreSessionResult> | null = null
let sessionChecked = false

export function restoreSession(): Promise<RestoreSessionResult> {
    if (session.getToken() && session.msUntilExpiry() > 0){
        return Promise.resolve({
            status: 'authenticated'
        })
    }
    if (restoring) {
        return restoring
    }

    if (sessionChecked && !session.getToken()) {
        return Promise.resolve({
            status: 'anonymous'
        })
    }

    restoring = api.refreshAccessToken()
        .then<RestoreSessionResult>(() => {
            sessionChecked = true

            return {
                status: 'authenticated'
            }
        })
        .catch((error: unknown): RestoreSessionResult => {
            if (isApiError(error) && error.kind === 'unauthorized') {
                sessionChecked = true
                return {
                    status: 'anonymous'
                }
            }

            return {
                status: 'error',
                error: toApiError(error)
            }
        })
        .finally(() => {
            restoring = null
        })
    return restoring
}

export type { ApiClient } from './client'
export { ApiError, isApiError, toApiError } from './errors'
export type { ApiErrorKind } from './errors'
export { session } from './session'
export type * from './types'
export { useApiQuery } from './useApiQuery'