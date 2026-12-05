import { describe, expect, it, vi } from 'vitest'

vi.mock('firebase/firestore', async (orig) => ({ ...(await orig<typeof import('firebase/firestore')>()), ...(await import('../test/fakeFirestore')).fakeFirestore }))

import { read, store } from '../test/fakeFirestore'
import { snapToAlbum } from '../lib/albumsRepo'
import { buildSeed } from './seedData'
import { seedOwnerData } from './seedRunner'

const DB = {} as never
const UID = 'local-owner'
const today = new Date(2026, 2, 10)
const under = (prefix: string) => [...store.keys()].filter((k) => k.startsWith(`${prefix}/`) && !k.slice(prefix.length + 1).includes('/'))
const docs = (prefix: string): Array<Record<string, unknown> & { id: string }> => under(prefix).map((k) => ({ ...read(k)!, id: k.split('/').pop()! }))

describe('seedOwnerData', async () => {
  const summary = await seedOwnerData(DB, UID, buildSeed(), today)
  const owned = docs(`users/${UID}/albums`).filter((a) => a.owned === true)
  const byTitle = (t: string) => docs(`users/${UID}/albums`).find((a) => a.title === t)!

  it('reports what it created', () => {
    expect(summary).toEqual({ albums: 12, copies: 13, reviews: 8, wantlist: 3, listens: 21, gear: 7, places: 3, prices: 4, siteCreated: true })
  })

  it('creates owned albums with the right number of copies', () => {
    expect(owned).toHaveLength(12)
    expect(byTitle('Kind of Blue')).toMatchObject({ copyCount: 2, owned: true })
    expect(byTitle('Abbey Road')).toMatchObject({ copyCount: 1, owned: true })
    expect(docs(`users/${UID}/copies`)).toHaveLength(13)
  })

  it('keeps wantlist albums out of the collection', () => {
    expect(byTitle('A Love Supreme')).toMatchObject({ owned: false, copyCount: 0 })
    expect(docs(`users/${UID}/wantlist`)).toHaveLength(3)
    expect(docs(`users/${UID}/wantlist`).every((w) => typeof w.albumId === 'string' && read(`users/${UID}/albums/${w.albumId}`))).toBe(true)
  })

  it('links copies to the places they were bought, and sessions to real albums', () => {
    const placeIds = new Set(docs(`users/${UID}/purchaseLocations`).map((p) => p.id))
    const withPlace = docs(`users/${UID}/copies`).filter((c) => c.purchaseLocationId)
    expect(withPlace.length).toBeGreaterThan(5)
    expect(withPlace.every((c) => placeIds.has(c.purchaseLocationId as string))).toBe(true)
    const albumIds = new Set(docs(`users/${UID}/albums`).map((a) => a.id))
    expect(docs(`users/${UID}/listeningSessions`).every((s) => albumIds.has(s.albumId as string))).toBe(true)
  })

  it('stores ratings, favorites and valid top tracks', () => {
    const kob = byTitle('Kind of Blue')
    const review = read(`users/${UID}/reviews/${kob.id}`)!
    expect(review).toMatchObject({ rating: 9.8, isFavorite: true })
    const trackIds = new Set((snapToAlbum({ id: kob.id as string, data: () => kob } as never)?.tracklist ?? []).map((t) => t.id))
    expect((review.topThreeTrackIds as string[]).every((id) => trackIds.has(id))).toBe(true)
  })

  it('sets up the public-by-default site, the same way the app does on first run', () => {
    const settings = read(`users/${UID}/settings/sharing`)!
    expect(settings).toMatchObject({ mode: 'public', publicByDefault: true })
    const share = settings.shareId as string
    expect(read('publicSite/main')).toMatchObject({ enabled: true, shareId: share })
    expect(under(`publicCollections/${share}/albums`)).toHaveLength(12)
    expect(under(`publicCollections/${share}/wantlist`)).toHaveLength(3)
    expect(under(`publicCollections/${share}/listens`)).toHaveLength(21)
    expect(under(`publicCollections/${share}/gear`)).toHaveLength(7)
    expect(under(`publicCollections/${share}/places`)).toHaveLength(2)
  })

  it('never copies private details to the public site', () => {
    const share = read(`users/${UID}/settings/sharing`)!.shareId as string
    const publicText = JSON.stringify([...store.entries()].filter(([k]) => k.startsWith(`publicCollections/${share}/`)))
    for (const secret of ['PRIVATE-SELLER', 'PRIVATE-NOTE', 'PRIVATE-WANT-NOTE', 'PRIVATE-GEAR-SHOP', '123 Main St', '45 River Rd']) expect(publicText, secret).not.toContain(secret)
  })

  it('saves default preferences', () => { expect(read(`users/${UID}/settings/preferences`)).toEqual({ ratingMax: 10, defaultCurrency: 'USD' }) })
})
