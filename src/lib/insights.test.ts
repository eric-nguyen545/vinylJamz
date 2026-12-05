import { describe, expect, it } from 'vitest'
import { addDays, favoriteGenre, loggingStreak } from './insights'
import { favoriteText, streakText } from '../components/InsightTiles'
import type { ListeningInsights } from './insights'

describe('addDays', () => {
  it('crosses month, year and leap-day boundaries', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
  it('is not affected by daylight-saving changes', () => {
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09')
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02')
  })
})

describe('loggingStreak', () => {
  const today = '2026-03-10'
  it('counts consecutive days ending today', () => {
    expect(loggingStreak(['2026-03-10', '2026-03-09', '2026-03-08'], today)).toMatchObject({ current: 3, loggedToday: true })
  })
  it('keeps the streak alive if you have not listened yet today', () => {
    expect(loggingStreak(['2026-03-09', '2026-03-08'], today)).toMatchObject({ current: 2, loggedToday: false })
  })
  it('breaks after a missed day', () => {
    expect(loggingStreak(['2026-03-08', '2026-03-07'], today).current).toBe(0)
    expect(loggingStreak(['2026-03-10', '2026-03-08'], today).current).toBe(1)
  })
  it('counts several listens on one day once, in any order', () => {
    expect(loggingStreak(['2026-03-09', '2026-03-10', '2026-03-10', '2026-03-09'], today).current).toBe(2)
  })
  it('works across a month boundary', () => {
    expect(loggingStreak(['2026-03-01', '2026-02-28', '2026-02-27'], '2026-03-01').current).toBe(3)
  })
  it('tracks the longest run in the data', () => {
    const s = loggingStreak(['2026-03-10', '2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04'], today)
    expect(s.current).toBe(1); expect(s.longest).toBe(4)
  })
  it('handles no listens', () => { expect(loggingStreak([], today)).toEqual({ current: 0, longest: 0, loggedToday: false, capped: false }) })
  it('flags a streak that runs to the edge of what was read', () => {
    expect(loggingStreak(['2026-03-10', '2026-03-09'], today, '2026-03-09').capped).toBe(true)
    expect(loggingStreak(['2026-03-10', '2026-03-09'], today, '2026-03-01').capped).toBe(false)
  })
})

describe('favoriteGenre', () => {
  it('picks the genre that appears in the most listens', () => {
    const f = favoriteGenre([{ genres: ['Jazz'] }, { genres: ['Rock', 'Jazz'] }, { genres: ['Rock'] }, { genres: ['Jazz'] }])
    expect(f).toEqual({ genre: 'Jazz', count: 3, total: 4 })
  })
  it('is case-insensitive and counts a genre once per listen', () => {
    expect(favoriteGenre([{ genres: ['jazz', 'Jazz'] }, { genres: ['JAZZ'] }, { genres: ['Rock'] }])).toEqual({ genre: 'jazz', count: 2, total: 3 })
  })
  it('breaks ties in favour of the more recent listen', () => {
    expect(favoriteGenre([{ genres: ['Blues'] }, { genres: ['Funk'] }])!.genre).toBe('Blues')
  })
  it('returns null when nothing has a genre', () => {
    expect(favoriteGenre([{ genres: [] }, { genres: ['  '] }])).toBeNull()
    expect(favoriteGenre([])).toBeNull()
  })
})

describe('tile text', () => {
  const base = (over: Partial<ListeningInsights>): ListeningInsights => ({ streak: { current: 0, longest: 0, loggedToday: false, capped: false }, favorite: null, lastTen: 0, ...over })
  it('shows a dash while loading', () => { expect(streakText(null).value).toBe('—'); expect(favoriteText(null).value).toBe('—') })
  it('describes the streak and nudges you to keep it going', () => {
    expect(streakText(base({ streak: { current: 5, longest: 9, loggedToday: true, capped: false } }))).toEqual({ value: '5 days', sub: 'Best: 9 days' })
    expect(streakText(base({ streak: { current: 1, longest: 1, loggedToday: false, capped: false } })).sub).toBe('Listen today to keep it going')
    expect(streakText(base({ streak: { current: 90, longest: 90, loggedToday: true, capped: true } })).value).toBe('90+ days')
    expect(streakText(base({})).sub).toBe('Log a listen to start one')
  })
  it('describes the favourite genre with its share of the last listens', () => {
    expect(favoriteText(base({ favorite: { genre: 'Jazz', count: 7, total: 10 }, lastTen: 10 }))).toEqual({ value: 'Jazz', sub: '7 of your last 10 listens' })
    expect(favoriteText(base({ lastTen: 3 })).value).toBe('None yet')
  })
})
