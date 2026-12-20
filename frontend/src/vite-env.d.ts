/// <reference types="vite/client"/>

interface ImportMetaEnv {
    /** для работы с mock-данными */
    readonly VITE_USE_MOCKS?: string
    /** Адрес API */
    readonly VITE_API_BASE_URL?: string
    /** Optional AI Discovery navigation and screens. */
    readonly VITE_AI_SEARCH_ENABLED?: string
    readonly VITE_AI_FOR_YOU_ENABLED?: string
    readonly VITE_AI_DISCOVERY_ENABLED?: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}
