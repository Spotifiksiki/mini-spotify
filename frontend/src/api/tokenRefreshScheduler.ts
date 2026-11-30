
import { session } from './session'

const REFRESH_BEFORE_EXPIRY_MS = 5 * 60 * 1000
const RETRY_DELAY_MS = 30 * 1000
const MIN_DELAY_MS = 1000

export function startTokenRefreshScheduler(refresh: () => Promise<unknown>): () => void {
    let timer: ReturnType<typeof setTimeout> | null = null
    let disposed = false
    let refreshing = false

    function clearTimer(): void {
        if (timer !== null) {
            clearTimeout(timer)
            timer = null
        }
    }

    function schedule(delay?: number): void {
        clearTimer()

        if (disposed || refreshing || !session.getToken()) {
            return
        }

        const remaining = session.msUntilExpiry()

        const timeout = delay ?? (
            remaining > REFRESH_BEFORE_EXPIRY_MS
                ? remaining - REFRESH_BEFORE_EXPIRY_MS
                : Math.max(
                    MIN_DELAY_MS,
                    Math.floor(remaining / 2),
                )
        )

        timer = setTimeout(
            () => void refreshNow(),
            Math.max(MIN_DELAY_MS, timeout),
        )
    }

    async function refreshNow(): Promise<void> {
        if (disposed || refreshing || !session.getToken()) {
            return
        }

        clearTimer()
        refreshing = true

        let failed = false

        try {
            await refresh()
        } catch {
            failed = true
        } finally {
            refreshing = false

            schedule(
                failed
                    ? RETRY_DELAY_MS
                    : undefined
            )
        }
    }

    function checkExpiry(): void {
        if (session.getToken() && session.msUntilExpiry() <= REFRESH_BEFORE_EXPIRY_MS) {
            void refreshNow()
        } else {
            schedule()
        }
    }

    function handleVisibility(): void {
        if (document.visibilityState === 'visible') {
            checkExpiry()
        }
    }

    const unsubscribe = session.subscribe(
        () => schedule(),
    )

    if (typeof document !== 'undefined') {
        document.addEventListener(
            'visibilitychange',
            handleVisibility,
        )
    }

    if (typeof window !== 'undefined') {
        window.addEventListener('focus', checkExpiry)
    }

    schedule()

    return () => {
        disposed = true

        clearTimer()
        unsubscribe()

        if (typeof document !== 'undefined') {
            document.removeEventListener(
                'visibilitychange',
                handleVisibility,
            )
        }

        if (typeof window !== 'undefined') {
            window.removeEventListener(
                'focus',
                checkExpiry,
            )
        }
    }
}
