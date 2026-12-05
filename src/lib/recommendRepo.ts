import { getDoc, getDocs, limit, orderBy, query, setDoc, where, type Firestore } from 'firebase/firestore'
import { recommendationsDoc, userCol, userDoc } from '../firebase/paths'
import { snapToAlbum, stableAlbumId } from './albumsRepo'
import { byNewest } from './insights'
import { makeNormalizedKey, makeSortTitle } from './normalize'
import { WANTLIST_WEIGHT, candidateKey, listenWeight, type Candidate, type SeedAlbum } from './recommend'
import { ACTIVE_WANT_STATUSES, albumInputSchema, type AlbumInput } from './schemas'
import { snapToSession, type StoredSession } from './sessionsRepo'
import { createWantlistEntry, type StoredWant } from './wantlistRepo'

/** Lookup keys for what is already on the wantlist, so it is never suggested again. */
export const wantKeys = (wants: Pick<StoredWant, 'albumTitle' | 'primaryArtist'>[]): string[] =>
  wants.filter((w) => w.albumTitle && w.primaryArtist).map((w) => candidateKey(w.primaryArtist!, w.albumTitle!))

const toSeed = (id: string, fallback: { title?: string; artist?: string }, album: ReturnType<typeof snapToAlbum>, origin: SeedAlbum['origin'], weight: number): SeedAlbum | null => {
  const title = album?.title ?? fallback.title ?? ''
  const artist = album?.primaryArtist ?? fallback.artist ?? ''
  return title || artist ? { id, title, primaryArtist: artist, genres: album?.genres ?? [], styles: album?.styles ?? [], origin, weight } : null
}

/**
 * The albums that describe your current taste: your five most recent listens (newest count most) and up to
 * five active wantlist items. About 15 small reads.
 */
export async function loadSeeds(db: Firestore, uid: string, wants: StoredWant[]): Promise<SeedAlbum[]> {
  const snap = await getDocs(query(userCol(db, uid, 'listeningSessions'), orderBy('date', 'desc'), limit(5)))
  const sessions = snap.docs.map(snapToSession).filter((s): s is StoredSession => s !== null).sort(byNewest)
  const wanted = wants.filter((w) => ACTIVE_WANT_STATUSES.includes(w.status)).slice(0, 5)
  const ids = [...new Set([...sessions.map((s) => s.albumId), ...wanted.map((w) => w.albumId)])]
  const albums = new Map(await Promise.all(ids.map(async (id) => [id, snapToAlbum(await getDoc(userDoc(db, uid, 'albums', id)))] as const)))

  const seeds = new Map<string, SeedAlbum>()
  sessions.forEach((s, i) => {
    const seed = toSeed(s.albumId, { title: s.albumTitle, artist: s.primaryArtist }, albums.get(s.albumId) ?? null, 'listen', listenWeight(i))
    if (seed && !seeds.has(s.albumId)) seeds.set(s.albumId, seed)
  })
  for (const w of wanted) {
    if (seeds.has(w.albumId)) continue
    const seed = toSeed(w.albumId, { title: w.albumTitle, artist: w.primaryArtist }, albums.get(w.albumId) ?? null, 'wantlist', WANTLIST_WEIGHT)
    if (seed) seeds.set(w.albumId, seed)
  }
  return [...seeds.values()]
}

/** True when the record is already in your collection (matched by provider ID, then by artist and title). */
export async function isOwned(db: Firestore, uid: string, c: Pick<Candidate, 'key' | 'discogsMasterId' | 'musicBrainzReleaseGroupId'>): Promise<boolean> {
  const stable = stableAlbumId({ discogsMasterId: c.discogsMasterId, musicBrainzReleaseGroupId: c.musicBrainzReleaseGroupId })
  if (stable && snapToAlbum(await getDoc(userDoc(db, uid, 'albums', stable)))?.owned) return true
  const hits = await getDocs(query(userCol(db, uid, 'albums'), where('normalizedKey', '==', c.key), limit(5)))
  return hits.docs.some((d) => d.data().owned === true)
}

const MAX_DISMISSED = 300

export async function loadDismissed(db: Firestore, uid: string): Promise<string[]> {
  const data = (await getDoc(recommendationsDoc(db, uid))).data()
  return Array.isArray(data?.dismissed) ? data.dismissed.filter((x: unknown): x is string => typeof x === 'string') : []
}

/** Remembers "not interested" so the record doesn't come back. Keeps the most recent 300. */
export async function dismissRecommendation(db: Firestore, uid: string, key: string): Promise<void> {
  const current = await loadDismissed(db, uid)
  if (current.includes(key)) return
  await setDoc(recommendationsDoc(db, uid), { dismissed: [...current, key].slice(-MAX_DISMISSED) })
}

/** An album-level record (no tracklist yet) for a suggested album. Choose a pressing later from the add page. */
export function recommendationToAlbum(c: Candidate): AlbumInput {
  return albumInputSchema.parse({
    title: c.title, sortTitle: makeSortTitle(c.title), artistNames: c.artistNames.length ? c.artistNames : [c.primaryArtist], primaryArtist: c.primaryArtist,
    releaseYear: c.releaseYear, artworkUrl: c.artworkUrl, genres: c.genres, styles: c.styles,
    discogsMasterId: c.discogsMasterId, musicBrainzReleaseGroupId: c.musicBrainzReleaseGroupId,
    externalIdentifiers: { ...(c.discogsMasterId ? { discogsMaster: c.discogsMasterId } : {}), ...(c.musicBrainzReleaseGroupId ? { musicbrainzReleaseGroup: c.musicBrainzReleaseGroupId } : {}) },
    metadataSources: [c.source, 'recommendation'], normalizedKey: makeNormalizedKey(c.primaryArtist, c.title),
  })
}

export const addRecommendationToWantlist = (db: Firestore, uid: string, c: Candidate) =>
  createWantlistEntry(db, uid, recommendationToAlbum(c), { priority: 'medium', status: 'want' })

