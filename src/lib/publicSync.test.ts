import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('firebase/firestore', async (orig) => ({ ...(await orig<typeof import('firebase/firestore')>()), ...(await import('../test/fakeFirestore')).fakeFirestore }))

import { SERVER_TS, commits, put, read, reset, store } from '../test/fakeFirestore'
import { groupChanges, publishChanges } from './publicSync'
import { allPublicFieldOptions, defaultSharingSettings, type SharingSettings } from './schemas'

const DB = {} as never
const SHARE = 'a'.repeat(32)
const pub = (name: string, id: string) => read(`publicCollections/${SHARE}/${name}/${id}`)

const album = (over: Record<string, unknown> = {}) => ({ title: 'Kind of Blue', sortTitle: 'kind of blue', artistNames: ['Miles Davis'], primaryArtist: 'Miles Davis', genres: ['Jazz'], owned: true, copyCount: 1, archived: false, ...over })
const settings = (over: Partial<SharingSettings> = {}): SharingSettings => ({ ...defaultSharingSettings(SHARE), ...over })
const save = (s: SharingSettings) => put('users/u/settings/sharing', s as unknown as Record<string, unknown>)

beforeEach(() => {
  reset()
  save(settings())
  put('users/u/albums/a1', album())
  put('users/u/reviews/a1', { rating: 9, review: 'Perfect.', vibes: ['late night'], topThreeTrackIds: [], isFavorite: true })
  put('users/u/copies/c1', { albumId: 'a1', format: 'LP', purchasePrice: 25, currency: 'USD', purchaseDate: '2025-02-01', seller: 'PRIVATE-SELLER', privateNotes: 'PRIVATE-NOTE' })
})

describe('groupChanges', () => {
  it('collapses a burst into one set per kind, and notices a full re-check', () => {
    const g = groupChanges([{ kind: 'album', id: 'a' }, { kind: 'album', id: 'a' }, { kind: 'album', id: 'b' }, { kind: 'gear', id: 'g' }, { kind: 'session', id: 's' }])
    expect([...g.album]).toEqual(['a', 'b']); expect([...g.gear]).toEqual(['g']); expect([...g.session]).toEqual(['s']); expect(g.all).toBe(false)
    expect(groupChanges([{ kind: 'all', id: '*' }]).all).toBe(true)
  })
})

describe('publishChanges: when it does nothing', () => {
  it('does nothing without sharing settings, when private, or when not in public-by-default mode', async () => {
    for (const s of [null, settings({ mode: 'off' }), settings({ publicByDefault: false })]) {
      reset(); if (s) save(s); put('users/u/albums/a1', album())
      const r = await publishChanges(DB, 'u', [{ kind: 'album', id: 'a1' }])
      expect(r).toEqual({ written: 0, deleted: 0, skipped: true })
      expect(commits).toHaveLength(0)
    }
  })
})

describe('publishChanges: albums', () => {
  it('publishes a new album with everything switched on, and never copies private details', async () => {
    const r = await publishChanges(DB, 'u', [{ kind: 'album', id: 'a1' }])
    expect(r).toMatchObject({ written: 1, deleted: 0, skipped: false })
    const doc = pub('albums', 'a1')!
    expect(doc).toMatchObject({ title: 'Kind of Blue', artistNames: ['Miles Davis'], rating: 9, review: 'Perfect.', vibes: ['late night'], publishedAt: SERVER_TS })
    expect(doc.purchases).toEqual([{ date: '2025-02-01', price: 25, currency: 'USD' }])
    expect(JSON.stringify(doc)).not.toContain('PRIVATE')
  })
  it('leaves out prices and review text when those switches are off', async () => {
    save(settings({ fieldOptions: { ...allPublicFieldOptions, money: false, review: false, rating: false } }))
    await publishChanges(DB, 'u', [{ kind: 'album', id: 'a1' }])
    const doc = pub('albums', 'a1')!
    expect(doc).not.toHaveProperty('purchases'); expect(doc).not.toHaveProperty('review'); expect(doc).not.toHaveProperty('rating')
    expect(doc.title).toBe('Kind of Blue')
  })
  it('takes an album down when it is hidden, archived, no longer owned, or the section is off', async () => {
    const cases: [string, () => void][] = [
      ['hidden', () => save(settings({ hidden: { albums: ['a1'], wantlist: [], gear: [], places: [] } }))],
      ['archived', () => put('users/u/albums/a1', album({ archived: true }))],
      ['not owned', () => put('users/u/albums/a1', album({ owned: false, copyCount: 0 }))],
      ['section off', () => save(settings({ sections: { ...settings().sections, collection: false } }))],
      ['deleted', () => { store.delete('users/u/albums/a1') }],
    ]
    for (const [label, arrange] of cases) {
      put(`publicCollections/${SHARE}/albums/a1`, { title: 'old' })
      arrange()
      const r = await publishChanges(DB, 'u', [{ kind: 'album', id: 'a1' }])
      expect(r.deleted, label).toBe(1)
      expect(pub('albums', 'a1'), label).toBeUndefined()
      reset(); save(settings()); put('users/u/albums/a1', album())
    }
  })
  it('re-checks an album’s listens when the album changes', async () => {
    put('users/u/listeningSessions/s1', { albumId: 'a1', date: '2026-03-01', albumTitle: 'Kind of Blue', primaryArtist: 'Miles Davis', completedAlbum: true, vibeTags: [], notes: 'PRIVATE-FEELING' })
    put('users/u/listeningSessions/s2', { albumId: 'a1', date: '2026-03-02', albumTitle: 'Kind of Blue', primaryArtist: 'Miles Davis', completedAlbum: true, vibeTags: [] })
    await publishChanges(DB, 'u', [{ kind: 'album', id: 'a1' }])
    expect(pub('listens', 's1')).toBeDefined(); expect(pub('listens', 's2')).toBeDefined()
    save(settings({ hidden: { albums: ['a1'], wantlist: [], gear: [], places: [] } }))
    await publishChanges(DB, 'u', [{ kind: 'album', id: 'a1' }])
    expect(pub('albums', 'a1')).toBeUndefined(); expect(pub('listens', 's1')).toBeUndefined(); expect(pub('listens', 's2')).toBeUndefined()
  })
})

describe('publishChanges: listens, wantlist, gear and places', () => {
  it('publishes a listen only for a public album, with notes only if allowed', async () => {
    put('users/u/listeningSessions/s1', { albumId: 'a1', date: '2026-03-01T10:00', albumTitle: 'Kind of Blue', primaryArtist: 'Miles Davis', completedAlbum: false, vibeTags: ['calm'], notes: 'my notes', locationText: 'PRIVATE-PLACE' })
    await publishChanges(DB, 'u', [{ kind: 'session', id: 's1' }])
    expect(pub('listens', 's1')).toMatchObject({ albumTitle: 'Kind of Blue', date: '2026-03-01', notes: 'my notes', vibeTags: ['calm'] })
    expect(JSON.stringify(pub('listens', 's1'))).not.toContain('PRIVATE-PLACE')
    save(settings({ fieldOptions: { ...allPublicFieldOptions, journalNotes: false } }))
    await publishChanges(DB, 'u', [{ kind: 'session', id: 's1' }])
    expect(pub('listens', 's1')).not.toHaveProperty('notes')
  })
  it('does not publish a listen of a private album, or when the journal section is off', async () => {
    put('users/u/listeningSessions/s1', { albumId: 'a1', date: '2026-03-01', albumTitle: 'Kind of Blue', completedAlbum: true, vibeTags: [] })
    save(settings({ hidden: { albums: ['a1'], wantlist: [], gear: [], places: [] } }))
    await publishChanges(DB, 'u', [{ kind: 'session', id: 's1' }])
    expect(pub('listens', 's1')).toBeUndefined()
    save(settings({ sections: { ...settings().sections, journal: false } }))
    await publishChanges(DB, 'u', [{ kind: 'session', id: 's1' }])
    expect(pub('listens', 's1')).toBeUndefined()
  })
  it('publishes wantlist items, hiding private notes and (unless allowed) target prices', async () => {
    put('users/u/wantlist/w1', { albumId: 'x', albumTitle: 'A Love Supreme', primaryArtist: 'John Coltrane', priority: 'high', status: 'want', targetPrice: 30, currency: 'USD', notes: 'PRIVATE-WANT-NOTE' })
    await publishChanges(DB, 'u', [{ kind: 'wantlist', id: 'w1' }])
    expect(pub('wantlist', 'w1')).toMatchObject({ albumTitle: 'A Love Supreme', priority: 'high', targetPrice: 30 })
    expect(JSON.stringify(pub('wantlist', 'w1'))).not.toContain('PRIVATE')
    save(settings({ fieldOptions: { ...allPublicFieldOptions, money: false } }))
    await publishChanges(DB, 'u', [{ kind: 'wantlist', id: 'w1' }])
    expect(pub('wantlist', 'w1')).not.toHaveProperty('targetPrice')
  })
  it('publishes gear without seller or notes, and removes deleted gear', async () => {
    put('users/u/gear/g1', { name: 'Rega Planar 3', category: 'turntable', purchasePrice: 599, currency: 'USD', seller: 'PRIVATE-SHOP', notes: 'PRIVATE' })
    await publishChanges(DB, 'u', [{ kind: 'gear', id: 'g1' }])
    expect(pub('gear', 'g1')).toMatchObject({ name: 'Rega Planar 3', purchasePrice: 599 })
    expect(JSON.stringify(pub('gear', 'g1'))).not.toContain('PRIVATE')
    put(`publicCollections/${SHARE}/gear/gone`, { name: 'old', category: 'other' })
    const r = await publishChanges(DB, 'u', [{ kind: 'gear', id: 'gone' }])
    expect(r.deleted).toBe(1); expect(pub('gear', 'gone')).toBeUndefined()
  })
  it('publishes only the position of a place, and skips unplaced ones', async () => {
    put('users/u/purchaseLocations/p1', { name: 'Downtown Vinyl', address: 'PRIVATE-ADDRESS', latitude: 44.97, longitude: -93.26, coordinatesVerified: true, source: 'manual' })
    put('users/u/purchaseLocations/p2', { name: 'Flea market', coordinatesVerified: false, source: 'manual' })
    await publishChanges(DB, 'u', [{ kind: 'place', id: 'p1' }, { kind: 'place', id: 'p2' }])
    expect(pub('places', 'p1')).toEqual({ name: 'Downtown Vinyl', latitude: 44.97, longitude: -93.26, publishedAt: SERVER_TS })
    expect(pub('places', 'p2')).toBeUndefined()
  })
})

describe('publishChanges: batching and full re-checks', () => {
  it('writes a burst of changes in one batch', async () => {
    put('users/u/gear/g1', { name: 'A', category: 'other' }); put('users/u/gear/g2', { name: 'B', category: 'other' })
    await publishChanges(DB, 'u', [{ kind: 'album', id: 'a1' }, { kind: 'gear', id: 'g1' }, { kind: 'gear', id: 'g2' }])
    expect(commits).toHaveLength(1)
    expect(commits[0]).toHaveLength(3)
  })
  it('re-publishes everything for a full re-check, except what is hidden', async () => {
    put('users/u/albums/a2', album({ title: 'Secret Album', sortTitle: 'secret album', primaryArtist: 'X', artistNames: ['X'] }))
    save(settings({ hidden: { albums: ['a2'], wantlist: [], gear: [], places: [] } }))
    const r = await publishChanges(DB, 'u', [{ kind: 'all', id: '*' }])
    expect(r.skipped).toBe(false)
    expect(pub('albums', 'a1')).toBeDefined()
    expect(pub('albums', 'a2')).toBeUndefined()
    expect(read(`publicCollections/${SHARE}`)).toMatchObject({ enabled: true })
    expect(read('publicSite/main')).toMatchObject({ enabled: true, shareId: SHARE })
  })
})
