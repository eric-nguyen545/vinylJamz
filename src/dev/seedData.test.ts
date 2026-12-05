import { describe, expect, it } from 'vitest'
import { favoriteGenre, loggingStreak } from '../lib/insights'
import { makeNormalizedKey } from '../lib/normalize'
import { buildSeed, daysAgoISO } from './seedData'

const seed = buildSeed()
const today = new Date(2026, 2, 10) // 10 March 2026

describe('daysAgoISO', () => {
  it('counts back in calendar days across month and year boundaries', () => {
    expect(daysAgoISO(today, 0)).toBe('2026-03-10')
    expect(daysAgoISO(today, 10)).toBe('2026-02-28')
    expect(daysAgoISO(new Date(2026, 0, 3), 5)).toBe('2025-12-29')
  })
})

describe('sample data', () => {
  it('has enough variety to try every page', () => {
    expect(seed.albums.length).toBeGreaterThanOrEqual(10)
    expect(seed.albums.some((a) => a.copies.length > 1)).toBe(true)
    expect(seed.albums.some((a) => a.review?.favorite)).toBe(true)
    expect(seed.albums.some((a) => a.review === undefined)).toBe(true)
    expect(new Set(seed.albums.flatMap((a) => a.genres)).size).toBeGreaterThanOrEqual(5)
    expect(seed.wantlist.length).toBeGreaterThanOrEqual(3)
    expect(seed.gear.length).toBeGreaterThanOrEqual(5)
  })
  it('covers the odd cases the pages must cope with', () => {
    expect(seed.places.some((p) => p.latitude === undefined)).toBe(true)
    expect(seed.places.some((p) => p.latitude !== undefined)).toBe(true)
    expect(seed.albums.some((a) => a.copies.some((c) => c.price === undefined))).toBe(true)
    expect(seed.albums.some((a) => a.copies.some((c) => c.price !== undefined && c.daysAgo === undefined))).toBe(true)
    expect(seed.gear.some((g) => g.price === undefined)).toBe(true)
  })
  it('is all in USD, with sensible prices and no future dates', () => {
    const prices = [...seed.albums.flatMap((a) => a.copies.map((c) => c.price)), ...seed.gear.map((g) => g.price), ...seed.observations.map((o) => o.price)].filter((n): n is number => n !== undefined)
    expect(prices.every((n) => n > 0 && n < 5000)).toBe(true)
    const days = [...seed.albums.flatMap((a) => a.copies.map((c) => c.daysAgo)), ...seed.gear.map((g) => g.daysAgo), ...seed.listens.map((l) => l.daysAgo), ...seed.observations.map((o) => o.daysAgo)].filter((n): n is number => n !== undefined)
    expect(days.every((n) => n >= 0)).toBe(true)
  })
  it('refers only to places and albums that exist, and top tracks that exist', () => {
    const places = new Set(seed.places.map((p) => p.key)), albums = new Map(seed.albums.map((a) => [a.key, a]))
    for (const a of seed.albums) for (const c of a.copies) if (c.place) expect(places.has(c.place), c.place).toBe(true)
    for (const l of seed.listens) expect(albums.has(l.album), l.album).toBe(true)
    for (const o of seed.observations) expect(albums.has(o.album), o.album).toBe(true)
    for (const a of seed.albums) for (const i of a.review?.top ?? []) expect(a.tracks?.[i], `${a.key} track ${i}`).toBeDefined()
  })
  it('ratings are on the 0-10 scale', () => {
    for (const a of seed.albums) if (a.review) expect(a.review.rating >= 0 && a.review.rating <= 10).toBe(true)
  })
  it('does not put a wantlist record in the collection', () => {
    const owned = new Set(seed.albums.map((a) => makeNormalizedKey(a.artist, a.title)))
    for (const w of seed.wantlist) expect(owned.has(makeNormalizedKey(w.artist, w.title)), w.title).toBe(false)
  })
  it('shows a 14-day logging streak and Jazz as the current favorite genre', () => {
    const dates = seed.listens.map((l) => daysAgoISO(today, l.daysAgo))
    expect(loggingStreak(dates, '2026-03-10')).toMatchObject({ current: 14, loggedToday: true })
    const genres = new Map(seed.albums.map((a) => [a.key, a.genres]))
    const lastTen = [...seed.listens].sort((a, b) => a.daysAgo - b.daysAgo).slice(0, 10).map((l) => ({ genres: genres.get(l.album)! }))
    expect(favoriteGenre(lastTen)).toMatchObject({ genre: 'Jazz', count: 6, total: 10 })
  })
  it('marks private details that must never appear on the public site', () => {
    const text = JSON.stringify(seed)
    expect(text).toContain('PRIVATE-SELLER'); expect(text).toContain('PRIVATE-NOTE'); expect(text).toContain('PRIVATE-WANT-NOTE'); expect(text).toContain('PRIVATE-GEAR-SHOP')
  })
})
