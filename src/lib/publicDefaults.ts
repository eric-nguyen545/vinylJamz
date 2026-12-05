import type { Firestore } from 'firebase/firestore'
import { defaultSharingSettings, type SharingSettings } from './schemas'
import { generateShareId } from './publicProjection'
import { loadOwnerData, loadSharing, publishSite, saveSharing, selectionFor } from './publicRepo'

export interface DefaultSiteDeps {
  load: () => Promise<SharingSettings | null>
  save: (s: SharingSettings) => Promise<void>
  publish: (s: SharingSettings) => Promise<unknown>
  newShareId: () => string
}

/**
 * First-run setup: if no sharing settings exist yet, create the public-by-default site and publish it.
 * Existing settings are never touched, so choices you already made (including "private") are kept.
 * Returns the new settings, or null when nothing was created.
 */
export async function createDefaultSiteIfMissing(d: DefaultSiteDeps): Promise<SharingSettings | null> {
  if (await d.load()) return null
  const settings = defaultSharingSettings(d.newShareId())
  await d.save(settings)
  await d.publish(settings)
  return settings
}

const inflight = new Map<string, Promise<SharingSettings | null>>()

/** Runs the first-run setup at most once per session, even if several parts of the app ask at the same time. */
export function ensureDefaultSite(db: Firestore, uid: string): Promise<SharingSettings | null> {
  const hit = inflight.get(uid)
  if (hit) return hit
  const run = createDefaultSiteIfMissing({
    load: () => loadSharing(db, uid),
    save: (s) => saveSharing(db, uid, s),
    publish: async (s) => { const data = await loadOwnerData(db, uid); return publishSite(db, uid, s, selectionFor(s, data, { albums: [], wantlist: [], gear: [], places: [] }), data) },
    newShareId: generateShareId,
  }).catch((e: unknown) => { inflight.delete(uid); throw e })
  inflight.set(uid, run)
  return run
}
