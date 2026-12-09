import { createHttpApi, type ApiClient } from './client'
import { DEMO_CREDENTIALS } from './mocks/data'
import { createMockApi } from './mocks/mockApi'
import { session } from './session'

const useMocks = import.meta.env.VITE_USE_MOCKS === 'true'

export const demoLoginCredentials = useMocks ? DEMO_CREDENTIALS : undefined

export const api: ApiClient = useMocks
    ? createMockApi()
    : createHttpApi(import.meta.env.VITE_API_BASE_URL ?? '/api/v1')

let restoring: Promise<void> | null = null

export function restoreSession(): Promise<void> {
    if (session.getToken()) return Promise.resolve()
    restoring ??= api.refreshAccessToken().then(
        () => undefined,
        () => undefined,
    ).finally(() => {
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
