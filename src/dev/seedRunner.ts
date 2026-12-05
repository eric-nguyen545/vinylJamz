import { setDoc, type Firestore } from 'firebase/firestore'
import { prefsDoc } from '../firebase/paths'
import { addCopy, createAlbum } from '../lib/albumsRepo'
import { createGear } from '../lib/gearRepo'
import { createLocation } from '../lib/locationsRepo'
import { makeNormalizedKey, makeSortTitle } from '../lib/normalize'
import { createObservation } from '../lib/pricingRepo'
import { ensureDefaultSite } from '../lib/publicDefaults'
import { saveReview } from '../lib/reviewsRepo'
import { albumInputSchema, type AlbumInput, type CopyInput } from '../lib/schemas'
import { createSession } from '../lib/sessionsRepo'
import { createWantlistEntry } from '../lib/wantlistRepo'
import { buildSeed, daysAgoISO, type SeedAlbum, type SeedData } from './seedData'

const albumInput = (a: { title: string; artist: string; year: number; genres: string[]; styles: string[]; tracks?: string[]; key?: string }): AlbumInput =>
  albumInputSchema.parse({
    title: a.title, sortTitle: makeSortTitle(a.title), artistNames: [a.artist], primaryArtist: a.artist, releaseYear: a.year, genres: a.genres, styles: a.styles,
    tracklist: (a.tracks ?? []).map((t, i) => ({ id: `${a.key ?? 't'}-${i + 1}`, position: String(i + 1), title: t })),
    metadataSources: ['seed'], normalizedKey: makeNormalizedKey(a.artist, a.title),
  })

export interface SeedSummary { albums: number; copies: number; reviews: number; wantlist: number; listens: number; gear: number; places: number; prices: number; siteCreated: boolean }

/** Writes the sample data using the app's own repository functions, so it goes through the same validation and rules. */
export async function seedOwnerData(db: Firestore, uid: string, data: SeedData = buildSeed(), today = new Date()): Promise<SeedSummary> {
  await setDoc(prefsDoc(db, uid), { ratingMax: 10, defaultCurrency: 'USD' })

  const place = new Map<string, string>()
  for (const l of data.places) {
    place.set(l.key, await createLocation(db, uid, {
      name: l.name, address: l.address, latitude: l.latitude, longitude: l.longitude,
      coordinatesVerified: l.latitude !== undefined, source: 'manual',
    }))
  }

  const albumId = new Map<string, string>()
  let copies = 0, reviews = 0
  const copyInput = (c: SeedAlbum['copies'][number]): Omit<CopyInput, 'albumId'> => ({
    format: c.format, vinylColor: c.vinylColor, pressingYear: c.pressingYear, releaseCountry: c.country, label: c.label, discCount: 1,
    recordCondition: c.record as CopyInput['recordCondition'], sleeveCondition: c.sleeve as CopyInput['sleeveCondition'],
    purchaseDate: c.daysAgo !== undefined ? daysAgoISO(today, c.daysAgo) : undefined, purchasePrice: c.price, currency: c.price !== undefined ? 'USD' : undefined,
    seller: c.seller, purchaseLocationId: c.place ? place.get(c.place) : undefined, privateNotes: c.notes,
  })
  for (const a of data.albums) {
    const [first, ...rest] = a.copies
    const made = await createAlbum(db, uid, albumInput({ ...a }), copyInput(first!))
    albumId.set(a.key, made.albumId); copies++
    for (const c of rest) { await addCopy(db, uid, made.albumId, copyInput(c)); copies++ }
    if (a.review) {
      await saveReview(db, uid, made.albumId, {
        rating: a.review.rating, review: a.review.text, vibes: a.review.vibes, isFavorite: a.review.favorite ?? false,
        topThreeTrackIds: (a.review.top ?? []).map((i) => `${a.key}-${i + 1}`), trackRatings: {}, favoriteMoments: [],
        firstListenedAt: a.review.firstListenedDaysAgo !== undefined ? daysAgoISO(today, a.review.firstListenedDaysAgo) : undefined,
      })
      reviews++
    }
  }

  for (const w of data.wantlist) {
    await createWantlistEntry(db, uid, albumInput({ ...w, key: 'want' }), { priority: w.priority, status: 'want', targetPrice: w.target, currency: w.target !== undefined ? 'USD' : undefined, desiredPressingNotes: w.pressing, notes: w.notes })
  }

  const byKey = new Map(data.albums.map((a) => [a.key, a]))
  for (const l of data.listens) {
    const a = byKey.get(l.album)!
    await createSession(db, uid, {
      albumId: albumId.get(l.album)!, date: daysAgoISO(today, l.daysAgo), completedAlbum: l.whole, locationText: l.where,
      vibeTags: l.mood ? [l.mood] : [], notes: l.notes, albumTitle: a.title, primaryArtist: a.artist,
    })
  }

  for (const g of data.gear) {
    await createGear(db, uid, {
      name: g.name, category: g.category, brand: g.brand, model: g.model, condition: g.condition,
      purchaseDate: g.daysAgo !== undefined ? daysAgoISO(today, g.daysAgo) : undefined, purchasePrice: g.price, currency: g.price !== undefined ? 'USD' : undefined, seller: g.seller,
    })
  }

  for (const o of data.observations) {
    await createObservation(db, uid, { albumId: albumId.get(o.album)!, provider: 'manual', observationType: o.type, price: o.price, currency: 'USD', observedAt: daysAgoISO(today, o.daysAgo), dataQuality: 'manual' })
  }

  // First-run setup, exactly as the app does it: a public-by-default site, so the public pages can be tested too.
  const site = await ensureDefaultSite(db, uid)
  return { albums: data.albums.length, copies, reviews, wantlist: data.wantlist.length, listens: data.listens.length, gear: data.gear.length, places: data.places.length, prices: data.observations.length, siteCreated: site !== null }
}
