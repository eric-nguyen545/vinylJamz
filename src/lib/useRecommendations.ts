import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { getFirebase } from '../firebase/config'
import type { DiscogsAuth } from './providers/discogs'
import { createRecommender } from './providers/discover'
import {
  buildRecommendations, composeExclude, pickRecommendations, recommendationSignature,
  type BuildResult, type Recommendation, type SeedAlbum,
} from './recommend'
import { dismissRecommendation, isOwned, loadDismissed, loadSeeds, wantKeys } from './recommendRepo'
import type { StoredWant } from './wantlistRepo'

export interface RecState { status: 'idle' | 'loading' | 'ready' | 'error'; recs: Recommendation[]; seeds: SeedAlbum[]; error: string | null; notice: string | null }
const idle: RecState = { status: 'idle', recs: [], seeds: [], error: null, notice: null }

/** Results are reused for a while so going back and forth between pages doesn't call Discogs again. */
const TTL = 15 * 60 * 1000
const cache = new Map<string, { at: number; result: BuildResult; seeds: SeedAlbum[]; notice: string | null }>()

/**
 * Five suggestions based on your latest listens and your wantlist. Loads once the wantlist and Discogs
 * settings are known; `refresh` explores different searches, and dismissing or adding a pick tops the list
 * up from the results already fetched, without new requests.
 */
export function useRecommendations(uid: string, wants: StoredWant[] | null, auth: DiscogsAuth | undefined, ready: boolean) {
  const [state, setState] = useState<RecState>(idle)
  const [variant, setVariant] = useState(0)
  const pool = useRef<BuildResult | null>(null)
  const seeds = useRef<SeedAlbum[]>([])
  const wanted = useRef<string[]>([])
  const dismissed = useRef<string[]>([])
  const skipNext = useRef(false)
  const wantIds = wants ? wants.map((w) => w.id).join(',') : null
  const authToken = auth && 'token' in auth ? auth.token : undefined
  const authKey = auth && 'key' in auth ? auth.key : undefined
  const authSecret = auth && 'secret' in auth ? auth.secret : undefined

  const load = useEffectEvent(async (cancelled: () => boolean) => {
    if (!wants) return
    setState((s) => ({ ...s, status: 'loading', error: null, notice: null }))
    try {
      const { db } = getFirebase()
      const [loadedSeeds, loadedDismissed] = await Promise.all([loadSeeds(db, uid, wants), loadDismissed(db, uid)])
      if (cancelled()) return
      seeds.current = loadedSeeds; dismissed.current = loadedDismissed; wanted.current = wantKeys(wants)
      const key = `${uid}|${recommendationSignature(loadedSeeds, variant, loadedDismissed.length)}|${auth ? 'd' : 'm'}`
      const hit = cache.get(key)
      if (hit && Date.now() - hit.at < TTL) {
        pool.current = hit.result
        setState({ status: 'ready', recs: hit.result.recommendations, seeds: loadedSeeds, error: null, notice: hit.notice })
        return
      }
      const notes: string[] = []
      const result = await buildRecommendations({
        seeds: loadedSeeds, wantKeys: wanted.current, dismissed: loadedDismissed, variant,
        discover: createRecommender(auth, (why) => notes.push(why)).discover, isOwned: (c) => isOwned(db, uid, c),
      })
      if (cancelled()) return
      pool.current = result
      cache.set(key, { at: Date.now(), result, seeds: loadedSeeds, notice: notes[0] ?? null })
      setState({ status: 'ready', recs: result.recommendations, seeds: loadedSeeds, error: null, notice: notes[0] ?? null })
    } catch (e) {
      if (!cancelled()) setState((s) => ({ ...s, status: 'error', error: e instanceof Error ? e.message : 'Could not load recommendations.' }))
    }
  })

  useEffect(() => {
    if (!ready || wantIds === null) return
    if (skipNext.current) { skipNext.current = false; return }
    let cancelled = false
    void Promise.resolve().then(() => load(() => cancelled))
    return () => { cancelled = true }
  }, [uid, ready, wantIds, variant, authToken, authKey, authSecret])

  const repick = useCallback(() => {
    if (!pool.current) return
    const ex = composeExclude({ wantKeys: wanted.current, dismissed: dismissed.current, ownedKeys: pool.current.ownedKeys, seeds: seeds.current })
    setState((s) => ({ ...s, recs: pickRecommendations(pool.current!.pool, ex, 5) }))
  }, [])

  const refresh = useCallback(() => setVariant((v) => v + 1), [])

  const dismiss = useCallback((rec: Recommendation) => {
    dismissed.current = [...dismissed.current, rec.key]
    repick()
    void dismissRecommendation(getFirebase().db, uid, rec.key).catch(() => { /* kept for this visit even if it couldn't be saved */ })
  }, [repick, uid])

  /** Call after the record was added to the wantlist: drop it and top the list up without reloading. */
  const markAdded = useCallback((rec: Recommendation) => {
    skipNext.current = true
    wanted.current = [...wanted.current, rec.key]
    repick()
  }, [repick])

  return { state, refresh, dismiss, markAdded }
}
