import { useEffect, useRef, useState } from 'react'
import { toApiError } from '../../api'
import type { ApiError } from '../../api'

export function useCollectionMutation() {
    const mounted = useRef(false)
    const locked = useRef(false)
    const [pending, setPending] = useState(false)
    const [error, setError] = useState<ApiError | null>(null)

    useEffect(() => {
        mounted.current = true
        return () => { mounted.current = false }
    }, [])

    async function run<T>(action: () => Promise<T>, onSuccess: (value: T) => void) {
        if (locked.current) return
        locked.current = true
        setPending(true)
        setError(null)
        try {
            const value = await action()
            if (mounted.current) onSuccess(value)
        } catch (cause) {
            if (mounted.current) setError(toApiError(cause))
        } finally {
            locked.current = false
            if (mounted.current) setPending(false)
        }
    }

    return { run, pending, error }
}
