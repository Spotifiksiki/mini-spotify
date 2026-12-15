type Listener = () => void

const listeners = new Set<Listener>()

export function notifyListeningHistoryUpdated(): void {
    listeners.forEach((listener) => listener())
}

export function subscribeToListeningHistory(
    listener: Listener,
): () => void {
    listeners.add(listener)

    return () => {
        listeners.delete(listener)
    }
}