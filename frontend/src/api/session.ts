
type Listener = () => void

interface SessionTokens {
    access_token: string
    expires_in: number
}

let token: string | null = null
let expiresAt = 0
let generation: string | null = null
const changeListeners = new Set<Listener>()
const expiredListeners = new Set<Listener>()

function notifyChange(): void {
    changeListeners.forEach((listener) => listener())
}

export interface SessionSnapshot {
    accessToken: string | null
    expiresAt: number
    generation: string | null
}

export const session = {
    getToken: (): string | null => token,

    getGeneration: (): string | null => generation,

    getSnapshot(): SessionSnapshot {
        return {
            accessToken: token,
            expiresAt,
            generation
        }
    },
    applySnapshot(snapshot: SessionSnapshot): void {
        token = snapshot.accessToken
        expiresAt = snapshot.expiresAt
        generation = snapshot.generation

        notifyChange()
    },

    msUntilExpiry: (): number => (token === null ? 0 : Math.max(0, expiresAt - Date.now())),

    setSession(tokens: SessionTokens, sessionGeneration = generation ?? crypto.randomUUID()): void {
        token = tokens.access_token
        expiresAt= Date.now() + tokens.expires_in * 1000
        generation = sessionGeneration

        notifyChange()
    },

    clear(): void {
        token = null
        expiresAt = 0
        generation = null

        notifyChange()
    },

    expire(): void{
        if(token === null) return
        session.clear()
        expiredListeners.forEach((listener) => listener())
    },

    subscribe(listener: Listener): () => void {
        changeListeners.add(listener)
        return () => changeListeners.delete(listener)
    },

    onExpired(listener: Listener): () => void {
        expiredListeners.add(listener)
        return () => expiredListeners.delete(listener)
    },
}