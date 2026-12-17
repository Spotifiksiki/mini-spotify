
type Listener = () => void

interface SessionTokens {
    access_token: string
    expires_in: number
}

let token: string | null = null
let expiresAt = 0
let generation = 0
const changeListeners = new Set<Listener>()
const expiredListeners = new Set<Listener>()

function notifyChange(): void {
    changeListeners.forEach((listener) => listener())
}

export const session = {
    getToken: (): string | null => token,
    getGeneration: (): number => generation,

    msUntilExpiry: (): number => (token === null ? 0 : Math.max(0, expiresAt - Date.now())),

    setSession(tokens: SessionTokens, newSession = false): void {
        if(newSession || token === null){
            generation += 1
        }

        token = tokens.access_token
        expiresAt= Date.now() + tokens.expires_in * 1000
        notifyChange()
    },

    clear(): void {
        generation += 1
        token = null
        expiresAt = 0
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