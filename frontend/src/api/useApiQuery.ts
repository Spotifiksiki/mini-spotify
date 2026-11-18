import { useCallback, useEffect, useState } from "react";
import { ApiError, toApiError } from "./errors";

export type QueryState<T> = 
    | { status: 'loading' }
    | { status: 'error'; error: ApiError }
    | { status: 'success'; data: T }

export function useApiQuery<T>(load: () => Promise<T>): QueryState<T> & { reload: () => void } {
    const [state, setState] = useState<QueryState<T>>({ status: 'loading' })
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        let cancelled = false
        load()
            .then((data) => {
                if (!cancelled) setState({ status: 'success', data })
            })
            .catch((error: unknown) => {
                if (!cancelled) setState({ status: 'error', error: toApiError(error) })
            })
        return () => {
            cancelled = true
        }
    }, [load, attempt])
    
    const reload = useCallback(() => {
        setState({ status: 'loading' })
        setAttempt((value) => value + 1)
    }, [])

    return { ...state, reload }
}