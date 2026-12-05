import { makeNormalizedKey } from './normalize'
import type { DiscoveryProvider, ProviderSource } from './providers/types'

/** An album that tells us about your taste: one of your latest listens, or something on your wantlist. */
export interface SeedAlbum {
  id: string
  title: string
  primaryArtist: string
  genres: string[]
  styles: string[]
  origin: 'listen' | 'wantlist'
  /** Newer listens count for more than older ones; wantlist items count a little less than listens. */
  weight: number
}

export interface DiscoveryQuery {
  kind: 'artist' | 'style' | 'genre'
  artist?: string
  genre?: string
  style?: string
  /** The strongest seed behind this search, used to explain the recommendation. */
  seed: SeedAlbum
  weight: number
}

export interface Candidate {
  key: string
  title: string
  artistNames: string[]
  primaryArtist: string
  releaseYear?: number
  artworkUrl?: string
  genres: string[]
  styles: string[]
  discogsMasterId?: string
  musicBrainzReleaseGroupId?: string
  /** Discogs "want" count when known; otherwise 0. */
  popularity: number
  source: ProviderSource
}

export interface Recommendation extends Candidate { query: DiscoveryQuery; score: number }

const lower = (s: string) => s.trim().toLowerCase()

/** Weights for the latest listens, newest first: 1, 0.88, 0.76 ... Wantlist items sit just under a mid-recent listen. */
export const listenWeight = (index: number) => Math.max(0.4, 1 - index * 0.12)
export const WANTLIST_WEIGHT = 0.6

const rotate = <T,>(xs: T[], by: number): T[] => (xs.length ? [...xs.slice(by % xs.length), ...xs.slice(0, by % xs.length)] : xs)

/**
 * Turns seed albums into a few searches: more records by the artists you've been playing, and
 * records in the same style or genre. Repeated artists and styles add up, so recurring tastes rank higher.
 * `variant` rotates the choice so "refresh" explores different searches.
 */
export function planQueries(seeds: SeedAlbum[], max = 4, variant = 0): DiscoveryQuery[] {
  const merged = new Map<string, DiscoveryQuery>()
  const add = (q: DiscoveryQuery, id: string) => {
    const hit = merged.get(id)
    if (!hit) { merged.set(id, q); return }
    hit.weight += q.weight
    if (q.seed.weight > hit.seed.weight) hit.seed = q.seed
  }
  for (const seed of seeds) {
    if (seed.primaryArtist.trim()) add({ kind: 'artist', artist: seed.primaryArtist.trim(), seed, weight: seed.weight * 1.4 }, `a|${lower(seed.primaryArtist)}`)
    const genre = seed.genres.find((g) => g.trim())
    const style = seed.styles.find((s) => s.trim())
    if (style) add({ kind: 'style', genre, style, seed, weight: seed.weight }, `s|${lower(genre ?? '')}|${lower(style)}`)
    else if (genre) add({ kind: 'genre', genre, seed, weight: seed.weight * 0.8 }, `g|${lower(genre)}`)
  }
  const byWeight = (a: DiscoveryQuery, b: DiscoveryQuery) => b.weight - a.weight || (a.artist ?? a.style ?? a.genre ?? '').localeCompare(b.artist ?? b.style ?? b.genre ?? '')
  const all = [...merged.values()].sort(byWeight)
  const artists = rotate(all.filter((q) => q.kind === 'artist'), variant)
  const similar = rotate(all.filter((q) => q.kind !== 'artist'), variant)
  // Keep a mix: up to two "more by this artist" searches, the rest by style or genre.
  const pickArtists = artists.slice(0, Math.min(2, max))
  const pickSimilar = similar.slice(0, max - pickArtists.length)
  const spare = artists.slice(pickArtists.length).slice(0, Math.max(0, max - pickArtists.length - pickSimilar.length))
  return [...pickArtists, ...pickSimilar, ...spare]
}

export interface ExcludeSets { keys: Set<string>; discogsMasters: Set<string>; musicBrainzGroups: Set<string> }

export const emptyExclude = (): ExcludeSets => ({ keys: new Set(), discogsMasters: new Set(), musicBrainzGroups: new Set() })

export function isExcluded(c: Pick<Candidate, 'key' | 'discogsMasterId' | 'musicBrainzReleaseGroupId'>, ex: ExcludeSets): boolean {
  return ex.keys.has(c.key)
    || (!!c.discogsMasterId && ex.discogsMasters.has(c.discogsMasterId))
    || (!!c.musicBrainzReleaseGroupId && ex.musicBrainzGroups.has(c.musicBrainzReleaseGroupId))
}

export const queryId = (q: DiscoveryQuery) => `${q.kind}|${lower(q.artist ?? '')}|${lower(q.genre ?? '')}|${lower(q.style ?? '')}`

/** Search weight plus a small bonus for records lots of people want (about +1 at 10,000 wants). */
export const scoreCandidate = (c: Pick<Candidate, 'popularity'>, q: DiscoveryQuery) => q.weight + Math.log10(1 + Math.max(0, c.popularity)) / 4

/**
 * Picks the best `n` records: drops anything you own, want or dismissed (and the seeds themselves),
 * keeps one entry per record, and spreads the picks so no single artist or search dominates.
 */
export function pickRecommendations(found: { cand: Candidate; query: DiscoveryQuery }[], exclude: ExcludeSets, n = 5, caps = { perArtist: 2, perQuery: 3 }): Recommendation[] {
  const best = new Map<string, Recommendation>()
  for (const { cand, query } of found) {
    if (isExcluded(cand, exclude)) continue
    const rec: Recommendation = { ...cand, query, score: scoreCandidate(cand, query) }
    const prev = best.get(cand.key)
    if (!prev || rec.score > prev.score) best.set(cand.key, rec)
  }
  const ranked = [...best.values()].sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
  const out: Recommendation[] = []
  const perArtist = new Map<string, number>(), perQuery = new Map<string, number>()
  for (const r of ranked) {
    if (out.length >= n) break
    const a = lower(r.primaryArtist), q = queryId(r.query)
    if ((perArtist.get(a) ?? 0) >= caps.perArtist || (perQuery.get(q) ?? 0) >= caps.perQuery) continue
    out.push(r); perArtist.set(a, (perArtist.get(a) ?? 0) + 1); perQuery.set(q, (perQuery.get(q) ?? 0) + 1)
  }
  // Too few after spreading? Fill up from what is left rather than showing fewer than asked for.
  for (const r of ranked) { if (out.length >= n) break; if (!out.includes(r)) out.push(r) }
  return out
}

/** Why a record is being suggested, in plain words. */
export function reasonText(r: Pick<Recommendation, 'query'>): { headline: string; detail: string } {
  const { seed, kind, artist, genre, style } = r.query
  const headline = seed.origin === 'listen' ? `Because you listened to “${seed.title}”` : `Because “${seed.title}” is on your wantlist`
  const detail = kind === 'artist' ? `More by ${artist}` : kind === 'style' ? `Same style: ${style}${genre ? ` (${genre})` : ''}` : `Same genre: ${genre}`
  return { headline, detail }
}

/** Stable identity of the inputs, so repeat visits can reuse results instead of calling the APIs again. */
export const recommendationSignature = (seeds: SeedAlbum[], variant: number, dismissed: number) =>
  `${variant}|${dismissed}|${seeds.map((s) => `${s.origin}:${s.id}`).join(',')}`

export const candidateKey = (artist: string, title: string) => makeNormalizedKey(artist, title)

export interface ExcludeInputs { wantKeys: Iterable<string>; dismissed: Iterable<string>; ownedKeys: Iterable<string>; seeds: SeedAlbum[] }

/** Everything that must not be suggested: owned, already wanted, dismissed, and the seed albums themselves. */
export function composeExclude({ wantKeys, dismissed, ownedKeys, seeds }: ExcludeInputs): ExcludeSets {
  const ex = emptyExclude()
  for (const k of [...wantKeys, ...dismissed, ...ownedKeys]) ex.keys.add(k)
  for (const s of seeds) ex.keys.add(candidateKey(s.primaryArtist, s.title))
  return ex
}

export interface BuildArgs {
  seeds: SeedAlbum[]
  wantKeys: Iterable<string>
  dismissed: string[]
  variant: number
  discover: DiscoveryProvider['discover']
  /** True when the record is already in the owner's collection. */
  isOwned: (c: Candidate) => Promise<boolean>
}
export interface BuildResult { recommendations: Recommendation[]; pool: { cand: Candidate; query: DiscoveryQuery }[]; ownedKeys: Set<string> }

/**
 * Runs the planned searches, ranks the results, and removes records you already own. Searches that fail
 * are skipped as long as at least one works; if every search fails the error is raised so the page can say so.
 */
export async function buildRecommendations(a: BuildArgs): Promise<BuildResult> {
  const plan = planQueries(a.seeds, 4, a.variant)
  if (!plan.length) return { recommendations: [], pool: [], ownedKeys: new Set() }
  const settled = await Promise.allSettled(plan.map(async (query) => (await a.discover({ artist: query.artist, genre: query.genre, style: query.style }, 30)).map((cand) => ({ cand, query }))))
  const ok = settled.filter((r): r is PromiseFulfilledResult<{ cand: Candidate; query: DiscoveryQuery }[]> => r.status === 'fulfilled')
  if (!ok.length) throw (settled[0] as PromiseRejectedResult).reason
  const pool = ok.flatMap((r) => r.value)

  // Only the likeliest candidates are checked against your collection, which keeps this to a handful of reads.
  const base = composeExclude({ wantKeys: a.wantKeys, dismissed: a.dismissed, ownedKeys: [], seeds: a.seeds })
  const shortlist = pickRecommendations(pool, base, 15)
  const owned = await Promise.all(shortlist.map((r) => a.isOwned(r).catch(() => false)))
  const ownedKeys = new Set(shortlist.filter((_, i) => owned[i]).map((r) => r.key))
  const recommendations = pickRecommendations(pool, composeExclude({ wantKeys: a.wantKeys, dismissed: a.dismissed, ownedKeys, seeds: a.seeds }), 5)
  return { recommendations, pool, ownedKeys }
}
