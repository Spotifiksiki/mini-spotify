import type { ApiErrorCode } from './types'

/**
 * Единый тип ошибки API. Всё, что выходит из клиента наружу, — только ApiError.
 *
 * kind:
 * - network        — нет сети, сервер недоступен, таймаут
 * - unauthorized   — 401: нужен вход, неверный пароль или сессия истекла
 * - http           — прочие 4xx (403, 404, 409, 416, 422 ...)
 * - server         — 5xx
 * - parse          — сервер ответил не тем форматом, который обещает контракт
 * - code           — поле `code` из тела ошибки контракта ({ code, message }), если есть
 * - message        — текст для пользователя.
 * - serverMessage  — исходный текст сервера.
 */

export type ApiErrorKind = 'network' | 'unauthorized' | 'http' | 'server' | 'parse'

export interface ApiErrorInit {
    kind: ApiErrorKind
    message: string
    status?: number
    code?: ApiErrorCode
    serverMessage?: string
    cause?: unknown
}

export class ApiError extends Error {
    readonly kind: ApiErrorKind
    readonly status: number | undefined
    readonly code: ApiErrorCode | undefined
    readonly serverMessage: string | undefined

    constructor(init: ApiErrorInit){
        super(init.message, { cause: init.cause })
        this.name = 'ApiError'
        this.kind = init.kind
        this.status = init.status
        this.code = init.code
        this.serverMessage = init.serverMessage
    }
}

export function isApiError(value: unknown): value is ApiError {
    return value instanceof ApiError
}

export function toApiError(value: unknown): ApiError {
    if(isApiError(value)) return value 
    return new ApiError({
        kind: 'network',
        message: 'Что-то пошло не так. Попробуйте ещё раз.',
        cause: value
    })
}

export const KIND_MESSAGES = {
    network: 'Нет связи с сервером. Проверьте интернет и попробуйте снова.',
    server: 'Сервер временно недоступен. Попробуйте чуть позже.',
    unauthorized: 'Нужно войти в аккаунт.',
    http: 'Не удалось выполнить запрос.',
    parse: 'Сервер вернул неожиданный ответ.',
} satisfies Record<ApiErrorKind, string>

export const CODE_MESSAGES = {
    validation_error: 'Проверьте введённые данные.',
    unauthorized: 'Нужно войти в аккаунт.',
    forbidden: 'Нет доступа к этому ресурсу.',
    not_found: 'Ничего не найдено.',
    conflict: 'Такая запись уже существует.',
    range_not_satisfiable: 'Запрошенный фрагмент аудио недоступен.',
    audio_url_invalid_or_expired: 'Ссылка на аудио устарела. Запросите новую.',
} satisfies Record<ApiErrorCode, string>

export const SESSION_EXPIRED_MESSAGE = 'Сессия истекла. Войдите снова.'
export const INVALID_CREDENTIALS_MESSAGE = 'Неверный email или пароль.'