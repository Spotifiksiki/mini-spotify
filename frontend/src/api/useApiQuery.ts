import { useCallback, useEffect, useState } from "react";
import { ApiError, toApiError } from "./errors";

export type QueryState<T> = 
    | { status: 'loading' }
    | { status: 'error'; error: ApiError }
    | { status: 'success'; data: T }

export function useApiQuery<T>(load: () => Promise<T>): QueryState<T> & { reload: () => void } {
    const [attempt, setAttempt] = useState(0)
    const [result, setResult] = useState<{ load: typeof load; attempt: number; state: QueryState<T> }>(
        { load, attempt, state: { status: 'loading' } },
    )

    useEffect(() => {
        let cancelled = false
        load()
            .then((data) => {
                if (!cancelled) setResult({ load, attempt, state: { status: 'success', data } })
            })
            .catch((error: unknown) => {
                if (!cancelled) setResult({ load, attempt, state: { status: 'error', error: toApiError(error) } })
            })
        return () => {
            cancelled = true
        }
    }, [load, attempt])
    
    const reload = useCallback(() => {
        setAttempt((value) => value + 1)
    }, [])

    const state = result.load === load && result.attempt === attempt ? result.state : { status: 'loading' as const }
    return { ...state, reload }
}
