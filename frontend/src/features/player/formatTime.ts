export function formatTime(seconds: number): string {
    const safeSeconds = Number.isFinite(seconds)
        ? Math.max(0, Math.floor(seconds))
        : 0

    const minutes = Math.floor(safeSeconds / 60)
    const remainder = safeSeconds % 60

    return `${minutes}:${String(remainder).padStart(2, '0')}`
}

