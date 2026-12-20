import { describe, expect, it } from 'vitest'

import {
    getUniquePlayedMs,
    mergeIntervals,
    readPlayedIntervals,
} from './intervals'

describe('playback intervals', () => {
    it('handles empty intervals', () => {
        expect(getUniquePlayedMs([])).toBe(0)
    })

    it('counts a single interval', () => {
        expect(
            getUniquePlayedMs([
                { start: 0, end: 10000 },
            ]),
        ).toBe(10000)
    })

    it('merges overlapping intervals', () => {
        expect(
            mergeIntervals([
                { start: 0, end: 40000 },
                { start: 20000, end: 60000 },
            ]),
        ).toEqual([
            { start: 0, end: 60000 },
        ])
    })

    it('does not count repeated intervals twice', () => {
        expect(
            getUniquePlayedMs([
                { start: 0, end: 10000 },
                { start: 0, end: 10000 },
            ]),
        ).toBe(10000)
    })

    it('does not count gaps caused by seeking', () => {
        expect(
            getUniquePlayedMs([
                { start: 0, end: 10000 },
                { start: 50000, end: 60000 },
            ]),
        ).toBe(20000)
    })

    it('merges adjacent intervals', () => {
        expect(
            mergeIntervals([
                { start: 0, end: 10000 },
                { start: 10000, end: 20000 },
            ]),
        ).toEqual([
            { start: 0, end: 20000 },
        ])
    })

    it('ignores invalid intervals', () => {
        expect(
            getUniquePlayedMs([
                { start: -1, end: 100 },
                { start: 100, end: 50 },
                { start: 0, end: Infinity },
                { start: 0, end: 1000 },
            ]),
        ).toBe(1000)
    })

    it('does not mutate the original intervals', () => {
        const intervals = [
            { start: 100, end: 200 },
            { start: 0, end: 150 },
        ]

        mergeIntervals(intervals)

        expect(intervals).toEqual([
            { start: 100, end: 200 },
            { start: 0, end: 150 },
        ])
    })

    it('converts browser ranges to milliseconds', () => {
        const ranges: TimeRanges = {
            length: 2,
            start: (index) => index === 0 ? 0 : 20,
            end: (index) => index === 0 ? 10 : 30,
        }

        expect(readPlayedIntervals(ranges)).toEqual([
            { start: 0, end: 10000 },
            { start: 20000, end: 30000 },
        ])
    })
})