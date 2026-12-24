import { expect, it } from 'vitest'
import { MOCK_TRACKS } from '../../api/mocks/data'
import type { HistoryEntry } from './historyService'
import { dnaRibbons, summarizeMusicDna } from './musicDna'

function entry(index: number, played: number, eventType: 'skipped' | 'listened' | 'completed'): HistoryEntry {
    const track = { ...MOCK_TRACKS[index % MOCK_TRACKS.length], id: String(index), genre: index === 1 ? 'Rock' : 'Jazz', artist: index === 1 ? 'B' : 'A' }
    return { track, event: { id: String(index), track_id: track.id, client_event_id: String(index), event_type: eventType, played_ms: played, position_ms: played, listen_ratio: .5, occurred_at: '2026-12-24T12:00:00Z' } }
}

it('uses actual playback duration, excludes skipped tracks from taste, ranks genres and repeats', () => {
    const profile = summarizeMusicDna([entry(0, 60_000, 'listened'), entry(0, 30_000, 'listened'), entry(1, 120_000, 'completed'), entry(2, 4_000, 'skipped')])
    expect(profile.playedMs).toBe(214_000)
    expect(profile.artist).toBe('A')
    expect(profile.uniqueTracks).toBe(2)
    expect(profile.listens).toBe(3)
    expect(profile.genres[0]).toEqual({ name: 'Rock', share: 120 / 210 })
})

it('has a deterministic neutral preview and changes shape with listening taste', () => {
    const empty = summarizeMusicDna([])
    expect(empty).toMatchObject({ listens: 0, playedMs: 0, genres: [] })
    expect(dnaRibbons(empty)).toEqual(dnaRibbons(empty))
    expect(dnaRibbons(summarizeMusicDna([entry(0, 60_000, 'listened')]))).not.toEqual(dnaRibbons(empty))
})
