import { useContext } from 'react'
import { PlayerContext } from './PlayerContext'
import type { PlayerContextValue } from './types'

export function usePlayer(): PlayerContextValue {
    const context = useContext(PlayerContext)

    if (!context) {
        throw new Error(
            'usePlayer must be used within PlayerProvider',
        )
    }

    return context
}