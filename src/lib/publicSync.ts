import { getDoc, getDocs, query, serverTimestamp, where, writeBatch, type DocumentReference, type Firestore } from 'firebase/firestore'
import { publicSubDoc, userCol, userDoc } from '../firebase/paths'
import { snapToAlbum, snapToCopy } from './albumsRepo'
import { snapToGear } from './gearRepo'
import { snapToLocation } from './locationsRepo'
import type { Change } from './publishQueue'
import { buildPublicAlbum, buildPublicGear, buildPublicListen, buildPublicPlace, buildPublicWant } from './publicProjection'
import { chunk, isAlbumPublic, isGearPublic, isListenPublic, isPlacePublic, isWantPublic, loadOwnerData, loadSharing, publishSite, selectionFor } from './publicRepo'
import { snapToReview } from './reviewsRepo'
import { listSessionsForAlbum, snapToSession } from './sessionsRepo'
import { snapToWant } from './wantlistRepo'

export interface Grouped { album: Set<string>; wantlist: Set<string>; session: Set<string>; gear: Set<string>; place: Set<string>; all: boolean }

/** Collapses a burst of changes into one set of ids per kind. */
export function groupChanges(changes: Change[]): Grouped {
  const g: Grouped = { album: new Set(), wantlist: new Set(), session: new Set(), gear: new Set(), place: new Set(), all: false }
  for (const c of changes) { if (c.kind === 'all') g.all = true; else g[c.kind].add(c.id) }
  return g
}

export interface SyncResult { written: number; deleted: number; skipped: boolean }

type Op = { kind: 'set'; ref: DocumentReference; data: Record<string, unknown> } | { kind: 'delete'; ref: DocumentReference }

/**
 * Brings the public copy up to date for just the records that changed. Does nothing unless the site is
 * on and in public-by-default mode (in "only the items I picked" mode, publishing is a deliberate step in Admin).
 * Each changed record costs a few reads and one write.
 */
export async function publishChanges(db: Firestore, uid: string, changes: Change[]): Promise<SyncResult> {
  const g = groupChanges(changes)
  const s = await loadSharing(db, uid)
  if (!s || s.mode === 'off' || !s.publicByDefault) return { written: 0, deleted: 0, skipped: true }

  if (g.all) {
    const data = await loadOwnerData(db, uid)
    const r = await publishSite(db, uid, s, selectionFor(s, data, { albums: [], wantlist: [], gear: [], places: [] }), data)
    const sum = (k: 'published' | 'removed') => Object.values(r).reduce((n, x) => n + x[k], 0)
    return { written: sum('published'), deleted: sum('removed'), skipped: false }
  }

  const o = s.fieldOptions
  const ops: Op[] = []
  const albumPublic = new Map<string, boolean>()
  const albumOf = async (id: string) => snapToAlbum(await getDoc(userDoc(db, uid, 'albums', id)))
  const set = (name: Parameters<typeof publicSubDoc>[2], id: string, data: Record<string, unknown>) => ops.push({ kind: 'set', ref: publicSubDoc(db, s.shareId, name, id), data: { ...data, publishedAt: serverTimestamp() } })
  const del = (name: Parameters<typeof publicSubDoc>[2], id: string) => ops.push({ kind: 'delete', ref: publicSubDoc(db, s.shareId, name, id) })

  for (const id of g.album) {
    const a = await albumOf(id)
    const visible = isAlbumPublic(s, a, id)
    albumPublic.set(id, visible)
    if (!visible || !a) del('albums', id)
    else {
      const review = o.rating || o.review || o.vibes || o.topTracks ? snapToReview(await getDoc(userDoc(db, uid, 'reviews', id))) : null
      const copies = o.pressingSummary || o.money
        ? (await getDocs(query(userCol(db, uid, 'copies'), where('albumId', '==', id)))).docs.map(snapToCopy).filter((c) => c !== null)
        : []
      set('albums', id, { ...buildPublicAlbum(a, review ?? undefined, copies, o) })
    }
    // Listening entries follow their album: hiding or removing an album takes its listens with it.
    if (s.sections.journal) for (const sess of await listSessionsForAlbum(db, uid, id)) g.session.add(sess.id)
  }

  for (const id of g.session) {
    const sess = snapToSession(await getDoc(userDoc(db, uid, 'listeningSessions', id)))
    if (!sess) { del('listens', id); continue }
    let pub = albumPublic.get(sess.albumId)
    if (pub === undefined) { pub = isAlbumPublic(s, await albumOf(sess.albumId), sess.albumId); albumPublic.set(sess.albumId, pub) }
    if (isListenPublic(s, pub)) set('listens', id, buildPublicListen(sess, o)); else del('listens', id)
  }

  for (const id of g.wantlist) {
    const w = snapToWant(await getDoc(userDoc(db, uid, 'wantlist', id)))
    if (w && isWantPublic(s, true, id)) set('wantlist', id, buildPublicWant(w, o)); else del('wantlist', id)
  }
  for (const id of g.gear) {
    const x = snapToGear(await getDoc(userDoc(db, uid, 'gear', id)))
    if (x && isGearPublic(s, true, id)) set('gear', id, buildPublicGear(x, o)); else del('gear', id)
  }
  for (const id of g.place) {
    const l = snapToLocation(await getDoc(userDoc(db, uid, 'purchaseLocations', id)))
    const p = l && isPlacePublic(s, l, id) ? buildPublicPlace(l) : null
    if (p) set('places', id, p); else del('places', id)
  }

  for (const part of chunk(ops, 400)) {
    const batch = writeBatch(db)
    for (const op of part) { if (op.kind === 'set') batch.set(op.ref, op.data); else batch.delete(op.ref) }
    await batch.commit()
  }
  return { written: ops.filter((x) => x.kind === 'set').length, deleted: ops.filter((x) => x.kind === 'delete').length, skipped: false }
}
