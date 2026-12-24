import type { HistoryEntry } from './historyService'

export const DNA_HISTORY_LIMIT = 50

export function summarizeMusicDna(entries: HistoryEntry[]) {
    const genres = new Map<string, number>()
    const artists = new Map<string, number>()
    const tracks = new Set<string>()
    let playedMs = 0
    let listens = 0
    for (const { event, track } of entries) {
        playedMs += event.played_ms
        if (event.event_type === 'skipped' || !track) continue
        listens++
        tracks.add(track.id)
        genres.set(track.genre, (genres.get(track.genre) ?? 0) + event.played_ms)
        artists.set(track.artist, (artists.get(track.artist) ?? 0) + 1)
    }
    const rank = (values: Map<string, number>) =>
        [...values].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    const rankedGenres = rank(genres)
    const total = rankedGenres.reduce((sum, [, ms]) => sum + ms, 0)
    return {
        events: entries.length,
        listens,
        playedMs,
        uniqueTracks: tracks.size,
        genres: rankedGenres.map(([name, ms]) => ({ name, share: total ? ms / total : 0 })),
        artist: rank(artists)[0]?.[0],
    }
}

export type MusicDna = ReturnType<typeof summarizeMusicDna>

// Radial ribbons are deterministic for the musical profile, rather than a random animation.
export function dnaRibbons(profile: MusicDna) {
    const signature = profile.genres.map(genre => genre.name + Math.round(genre.share * 100)).join('|') + (profile.artist ?? '')
    const seed = [...signature].reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0, 0)
    const phase = (seed % 360) * Math.PI / 180
    const petals = 3 + Math.min(3, profile.genres.length)
    const bias = profile.genres[0]?.share ?? 0.4
    return Array.from({ length: 3 }, (_, layer) =>
        Array.from({ length: 24 }, (_, line) => {
            const offset = (line - 11.5) / 23
            const points = Array.from({ length: 361 }, (_, step) => {
                const t = step * 2 * Math.PI / 360
                const fold = (1 + Math.cos(petals * t + phase + layer * 1.3 + offset * 1.02)) / 2
                const radius = (21 + 234 * Math.pow(fold, .78)) *
                    (0.87 + 0.13 * Math.cos(3 * t + phase + layer)) * (0.91 + 0.09 * layer)
                const angle = t + 0.22 * Math.sin(2 * t + layer + phase) +
                    offset * (0.18 + bias * 0.22) * Math.sin(3 * t + layer)
                return `${(300 + radius * Math.cos(angle)).toFixed(1)},${(300 + radius * Math.sin(angle)).toFixed(1)}`
            })
            return 'M' + points.join('L') + 'Z'
        }),
    )
}
