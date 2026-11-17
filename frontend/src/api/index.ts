import { createHttpApi, type ApiClient } from './client'
import { session } from './session'

export const api: ApiClient = createHttpApi(import.meta.env.VITE_API_BASE_URL ?? '/api/v1')

let restoring: Promise<void> | null = null

export function restoreSession(): Promise<void> {
    if (session.getToken()) return Promise.resolve()
    restoring ??= api.refreshAccessToken().then(
        () => undefined,
        () => undefined,
    )
    return restoring
}

export type { ApiClient } from './client'
export { ApiError, isApiError, toApiError } from './errors'
export type { ApiErrorKind } from './errors'
export { session } from './session'
export type * from './types'