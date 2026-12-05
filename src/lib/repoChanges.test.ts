import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('firebase/firestore', async (orig) => ({ ...(await orig<typeof import('firebase/firestore')>()), ...(await import('../test/fakeFirestore')).fakeFirestore }))

import { put, reset } from '../test/fakeFirestore'
import { addCopy, createAlbum, deleteAlbumWithCopies, deleteCopy, setArchived, updateCopy } from './albumsRepo'
import { runImport } from './dataRepo'
import { createGear, deleteGear, updateGear } from './gearRepo'
import { createLocation, deleteLocation, updateLocation } from './locationsRepo'
import { saveDiscogsStats, setDiscogsRelease } from './pricingRepo'
import { onDirty, type Change } from './publishQueue'
import { deleteReview, saveReview } from './reviewsRepo'
import { albumInputSchema } from './schemas'
import { createSession, deleteSession, updateSession } from './sessionsRepo'
import { createWantlistEntry, deleteWantlistItem, purchaseWantlistItem, updateWantlistItem, type StoredWant } from './wantlistRepo'

const DB = {} as never
const album = albumInputSchema.parse({ title: 'Kind of Blue', sortTitle: 'kind of blue', artistNames: ['Miles Davis'], primaryArtist: 'Miles Davis' })
const session = { albumId: 'a1', date: '2026-03-01', completedAlbum: true, vibeTags: [] }
const seedAlbum = () => put('users/u/albums/a1', { title: 'T', sortTitle: 't', artistNames: ['A'], primaryArtist: 'A', owned: true, copyCount: 1, archived: false })

let seen: Change[] = []
let off: () => void
beforeEach(() => { reset(); seen = []; off = onDirty((c) => seen.push(c)) })
afterEach(() => off())

const has = (kind: Change['kind'], id: string) => seen.some((c) => c.kind === kind && c.id === id)

/**
 * Every function that saves or deletes something that can appear on the public site must announce it,
 * otherwise auto-publishing would silently miss that change.
 */
describe('writes announce what changed (so the public site stays in sync)', () => {
  it('albums and copies', async () => {
    const made = await createAlbum(DB, 'u', album, { format: 'LP', discCount: 1 })
    expect(has('album', made.albumId)).toBe(true)
    seen = []; seedAlbum(); put('users/u/copies/c1', { albumId: 'a1' })
    await addCopy(DB, 'u', 'a1', { format: 'LP', discCount: 1 }); expect(has('album', 'a1')).toBe(true)
    seen = []; await updateCopy(DB, 'u', 'a1', 'c1', { format: '12"', discCount: 1 }); expect(has('album', 'a1')).toBe(true)
    seen = []; await deleteCopy(DB, 'u', 'a1', 'c1'); expect(has('album', 'a1')).toBe(true)
    seen = []; await setArchived(DB, 'u', 'a1', true); expect(has('album', 'a1')).toBe(true)
  })

  it('deleting an album announces the album and each listen that went with it', async () => {
    seedAlbum(); put('users/u/listeningSessions/s1', session); put('users/u/listeningSessions/s2', session); put('users/u/copies/c1', { albumId: 'a1' })
    await deleteAlbumWithCopies(DB, 'u', 'a1')
    expect(has('album', 'a1')).toBe(true); expect(has('session', 's1')).toBe(true); expect(has('session', 's2')).toBe(true)
  })

  it('reviews and Discogs details, which show on the public album', async () => {
    await saveReview(DB, 'u', 'a1', { vibes: [], topThreeTrackIds: [], trackRatings: {}, favoriteMoments: [], isFavorite: false }); expect(has('album', 'a1')).toBe(true)
    seen = []; await deleteReview(DB, 'u', 'a1'); expect(has('album', 'a1')).toBe(true)
    seedAlbum()
    seen = []; await setDiscogsRelease(DB, 'u', 'a1', '123'); expect(has('album', 'a1')).toBe(true)
    seen = []; await saveDiscogsStats(DB, 'u', 'a1', { rating: 4, fetchedAt: '2026-01-01T00:00:00Z' }); expect(has('album', 'a1')).toBe(true)
  })

  it('wantlist', async () => {
    const made = await createWantlistEntry(DB, 'u', album, { priority: 'medium', status: 'want' })
    expect(has('wantlist', made.wantId)).toBe(true)
    put('users/u/wantlist/w1', { albumId: 'a1', priority: 'medium', status: 'want' }); seedAlbum()
    seen = []; await updateWantlistItem(DB, 'u', 'w1', { priority: 'high', status: 'found' }); expect(has('wantlist', 'w1')).toBe(true)
    seen = []; await purchaseWantlistItem(DB, 'u', 'w1', 'a1', { format: 'LP', discCount: 1 }); expect(has('wantlist', 'w1')).toBe(true); expect(has('album', 'a1')).toBe(true)
    seen = []; await deleteWantlistItem(DB, 'u', { id: 'w1', albumId: 'a1' } as StoredWant); expect(has('wantlist', 'w1')).toBe(true)
  })

  it('listening sessions', async () => {
    const id = await createSession(DB, 'u', session); expect(has('session', id)).toBe(true)
    seen = []; await updateSession(DB, 'u', id, session); expect(has('session', id)).toBe(true)
    seen = []; await deleteSession(DB, 'u', id); expect(has('session', id)).toBe(true)
  })

  it('gear', async () => {
    const id = await createGear(DB, 'u', { name: 'Deck', category: 'turntable' }); expect(has('gear', id)).toBe(true)
    seen = []; await updateGear(DB, 'u', id, { name: 'Deck 2', category: 'turntable' }); expect(has('gear', id)).toBe(true)
    seen = []; await deleteGear(DB, 'u', id); expect(has('gear', id)).toBe(true)
  })

  it('places', async () => {
    const input = { name: 'Shop', latitude: 1, longitude: 2, coordinatesVerified: true, source: 'manual' as const }
    const id = await createLocation(DB, 'u', input); expect(has('place', id)).toBe(true)
    seen = []; await updateLocation(DB, 'u', id, input); expect(has('place', id)).toBe(true)
    seen = []; await deleteLocation(DB, 'u', id); expect(has('place', id)).toBe(true)
  })

  it('a backup import asks for a full re-check', async () => {
    await runImport(DB, 'u', [], () => {})
    expect(seen).toEqual([{ kind: 'all', id: '*' }])
  })

  it('stays silent when nothing is listening (so saving works the same without the auto-publisher)', async () => {
    off()
    await expect(createGear(DB, 'u', { name: 'Deck', category: 'turntable' })).resolves.toBeTruthy()
  })
})
