import { useSyncExternalStore } from 'react'

import { session } from '../api'

export function useSessionGeneration(): number {
    return useSyncExternalStore(
        session.subscribe,
        session.getGeneration,
        session.getGeneration,
    )
}