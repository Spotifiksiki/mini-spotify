/// <reference types="vite/client"/>

interface ImportMetaEnv {
    /** для работы с mock-данными */
    readonly VITE_USE_MOCKS?: string
    /** Адрес API */
    readonly VITE_API_BASE_URL?: string

}

interface ImportMeta {
    readonly env: ImportMetaEnv
}
