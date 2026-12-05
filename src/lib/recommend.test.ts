import { describe, expect, it } from 'vitest'
import {
  WANTLIST_WEIGHT, candidateKey, emptyExclude, isExcluded, listenWeight, pickRecommendations, planQueries, reasonText, recommendationSignature, scoreCandidate,
  type Candidate, type DiscoveryQuery, type SeedAlbum,
} from './recommend'

const seed = (id: string, artist: string, genres: string[], styles: string[], origin: 'listen' | 'wantlist' = 'listen', weight = 1): SeedAlbum => ({ id, title: `${artist} album`, primaryArtist: artist, genres, styles, origin, weight })
const cand = (artist: string, title: string, popularity = 0, over: Partial<Candidate> = {}): Candidate => ({ key: candidateKey(artist, title), title, artistNames: [artist], primaryArtist: artist, genres: [], styles: [], popularity, source: 'discogs', ...over })
const q = (kind: DiscoveryQuery['kind'], weight: number, artist = 'A', origin: 'listen' | 'wantlist' = 'listen'): DiscoveryQuery => ({ kind, artist: kind === 'artist' ? artist : undefined, genre: 'Jazz', style: kind === 'style' ? 'Modal' : undefined, seed: seed('s', artist, ['Jazz'], [], origin), weight })

describe('weights', () => {
  it('count newer listens for more than older ones, and never below a floor', () => {
    expect(listenWeight(0)).toBe(1)
    expect(listenWeight(1)).toBeCloseTo(0.88)
    expect(listenWeight(4)).toBeCloseTo(0.52)
    expect(listenWeight(20)).toBe(0.4)
    expect(WANTLIST_WEIGHT).toBeLessThan(listenWeight(0))
  })
})

describe('planQueries', () => {
  const seeds = [
    seed('1', 'Miles Davis', ['Jazz'], ['Modal'], 'listen', 1),
    seed('2', 'John Coltrane', ['Jazz'], ['Modal', 'Hard Bop'], 'listen', 0.88),
    seed('3', 'Funkadelic', ['Funk / Soul'], [], 'listen', 0.76),
    seed('4', 'Sade', ['Pop'], ['Smooth Jazz'], 'wantlist', 0.6),
  ]
  it('mixes more-by-artist searches with same-style searches', () => {
    const plan = planQueries(seeds, 4)
    expect(plan).toHaveLength(4)
    expect(plan.filter((p) => p.kind === 'artist').length).toBeLessThanOrEqual(2)
    expect(plan.some((p) => p.kind !== 'artist')).toBe(true)
  })
  it('adds up a style that comes up in several seeds, so a recurring taste ranks first', () => {
    const modal = planQueries(seeds, 4).find((p) => p.style === 'Modal')!
    expect(modal.weight).toBeCloseTo(1.88)
    expect(modal.seed.id).toBe('1')
  })
  it('falls back to a genre search when a seed has no style', () => {
    const g = planQueries([seed('3', 'Funkadelic', ['Funk / Soul'], [], 'listen', 1)], 4).find((p) => p.kind === 'genre')
    expect(g).toMatchObject({ genre: 'Funk / Soul', weight: 0.8 })
  })
  it('never asks for more searches than requested, and nothing for no seeds', () => {
    expect(planQueries(seeds, 2)).toHaveLength(2)
    expect(planQueries([], 4)).toEqual([])
  })
  it('lets refresh explore different searches', () => {
    const key = (p: DiscoveryQuery[]) => p.map((x) => x.artist ?? x.style ?? x.genre).join('|')
    const many = Array.from({ length: 6 }, (_, i) => seed(String(i), `Artist ${i}`, ['G'], [`Style ${i}`], 'listen', 1 - i * 0.05))
    expect(key(planQueries(many, 3, 0))).not.toBe(key(planQueries(many, 3, 1)))
  })
  it('handles seeds with no artist or genre information', () => {
    expect(planQueries([seed('x', '', [], [])], 4)).toEqual([])
  })
})

describe('pickRecommendations', () => {
  const ex = () => emptyExclude()
  it('returns the best five, highest score first', () => {
    const found = Array.from({ length: 8 }, (_, i) => ({ cand: cand(`Artist ${i}`, `T${i}`, i * 100), query: q('style', 1) }))
    const out = pickRecommendations(found, ex(), 5)
    expect(out).toHaveLength(5)
    expect(out[0]!.title).toBe('T7')
    expect(out.map((r) => r.score)).toEqual([...out.map((r) => r.score)].sort((a, b) => b - a))
  })
  it('drops what you own, want or dismissed, matched by key and by provider id', () => {
    const e = ex(); e.keys.add(candidateKey('Miles Davis', 'Kind of Blue')); e.discogsMasters.add('99'); e.musicBrainzGroups.add('g1')
    const found = [
      { cand: cand('Miles Davis', 'Kind of Blue'), query: q('artist', 1) },
      { cand: cand('X', 'By master', 0, { discogsMasterId: '99' }), query: q('artist', 1) },
      { cand: cand('Y', 'By group', 0, { source: 'musicbrainz', musicBrainzReleaseGroupId: 'g1' }), query: q('artist', 1) },
      { cand: cand('Z', 'Keeper'), query: q('artist', 1) },
    ]
    expect(pickRecommendations(found, e, 5).map((r) => r.title)).toEqual(['Keeper'])
    expect(isExcluded(found[1]!.cand, e)).toBe(true)
  })
  it('matches differently spelled titles by normalized key', () => {
    const e = ex(); e.keys.add(candidateKey('The Beatles', 'Abbey Road'))
    expect(pickRecommendations([{ cand: cand('Beatles', 'ABBEY ROAD!'), query: q('artist', 1) }], e, 5)).toEqual([])
  })
  it('keeps one entry per record, using its best score', () => {
    const found = [{ cand: cand('A', 'Same'), query: q('genre', 0.5) }, { cand: cand('A', 'Same'), query: q('artist', 1.4) }]
    const out = pickRecommendations(found, ex(), 5)
    expect(out).toHaveLength(1); expect(out[0]!.query.kind).toBe('artist')
  })
  it('spreads picks so one artist does not take over', () => {
    const found = [
      ...['1', '2', '3', '4'].map((n) => ({ cand: cand('Miles Davis', `MD ${n}`, 1000), query: q('artist', 2, 'Miles Davis') })),
      ...['a', 'b', 'c'].map((n, i) => ({ cand: cand(`Other ${n}`, `O ${n}`, 0), query: q('style', 0.5 - i * 0.01) })),
    ]
    const out = pickRecommendations(found, ex(), 5)
    expect(out.filter((r) => r.primaryArtist === 'Miles Davis')).toHaveLength(2)
    expect(out).toHaveLength(5)
  })
  it('still returns five when spreading alone would leave gaps', () => {
    const found = ['1', '2', '3', '4', '5', '6'].map((n) => ({ cand: cand('Solo', `S${n}`), query: q('artist', 1, 'Solo') }))
    expect(pickRecommendations(found, ex(), 5)).toHaveLength(5)
  })
  it('returns fewer only when there are fewer candidates', () => {
    expect(pickRecommendations([{ cand: cand('A', 'One'), query: q('artist', 1) }], ex(), 5)).toHaveLength(1)
    expect(pickRecommendations([], ex(), 5)).toEqual([])
  })
})

describe('scoring and explanations', () => {
  it('gives popular records a small boost without overpowering the match', () => {
    const query = q('style', 1)
    expect(scoreCandidate({ popularity: 0 }, query)).toBe(1)
    expect(scoreCandidate({ popularity: 10000 }, query)).toBeGreaterThan(1.9)
    expect(scoreCandidate({ popularity: 10000 }, query)).toBeLessThan(2.1)
    expect(scoreCandidate({ popularity: -5 }, query)).toBe(1)
  })
  it('explains a suggestion in plain words', () => {
    expect(reasonText({ query: { ...q('artist', 1, 'Miles Davis'), seed: seed('1', 'Miles Davis', [], [], 'listen') } })).toEqual({ headline: 'Because you listened to “Miles Davis album”', detail: 'More by Miles Davis' })
    expect(reasonText({ query: { ...q('style', 1, 'X', 'wantlist'), seed: seed('2', 'X', [], [], 'wantlist') } })).toEqual({ headline: 'Because “X album” is on your wantlist', detail: 'Same style: Modal (Jazz)' })
    expect(reasonText({ query: { ...q('genre', 1), kind: 'genre' } }).detail).toBe('Same genre: Jazz')
  })
  it('changes the signature when seeds, variant or dismissals change', () => {
    const s = [seed('1', 'A', [], [])]
    const base = recommendationSignature(s, 0, 0)
    expect(recommendationSignature(s, 1, 0)).not.toBe(base)
    expect(recommendationSignature(s, 0, 1)).not.toBe(base)
    expect(recommendationSignature([...s, seed('2', 'B', [], [], 'wantlist')], 0, 0)).not.toBe(base)
    expect(recommendationSignature(s, 0, 0)).toBe(base)
  })
})

import { buildRecommendations, composeExclude } from './recommend'
import type { Candidate as C } from './recommend'

describe('buildRecommendations', () => {
  const seeds = [seed('1', 'Miles Davis', ['Jazz'], ['Modal'], 'listen', 1), seed('2', 'Sade', ['Pop'], ['Smooth Jazz'], 'wantlist', 0.6)]
  const lib = (artist: string, n: number): C[] => Array.from({ length: n }, (_, i) => cand(artist, `${artist} ${i}`, (n - i) * 100))

  it('turns seeds into five suggestions, none of them the seeds themselves', async () => {
    const discover = async (p: { artist?: string }) => (p.artist ? [...lib(p.artist, 4), cand('Miles Davis', 'Miles Davis album')] : lib('Various', 6))
    const out = await buildRecommendations({ seeds, wantKeys: [], dismissed: [], variant: 0, discover, isOwned: async () => false })
    expect(out.recommendations).toHaveLength(5)
    expect(out.recommendations.map((r) => r.title)).not.toContain('Miles Davis album')
  })

  it('removes records you already own, found by checking only the shortlist', async () => {
    const owned = new Set([candidateKey('Miles Davis', 'Miles Davis 0')])
    const calls: string[] = []
    const out = await buildRecommendations({
      seeds, wantKeys: [], dismissed: [], variant: 0, discover: async (p) => lib(p.artist ?? 'Various', 8),
      isOwned: async (c) => { calls.push(c.key); return owned.has(c.key) },
    })
    expect(out.recommendations.map((r) => r.key)).not.toContain([...owned][0])
    expect(out.ownedKeys.has([...owned][0]!)).toBe(true)
    expect(calls.length).toBeLessThanOrEqual(15)
  })

  it('leaves out what is already on the wantlist and what was dismissed', async () => {
    const out = await buildRecommendations({
      seeds, wantKeys: [candidateKey('Sade', 'Sade 0')], dismissed: [candidateKey('Sade', 'Sade 1')], variant: 0,
      discover: async (p) => lib(p.artist ?? 'Sade', 5), isOwned: async () => false,
    })
    const titles = out.recommendations.map((r) => r.title)
    expect(titles).not.toContain('Sade 0'); expect(titles).not.toContain('Sade 1')
  })

  it('keeps going when some searches fail, but reports it when all of them do', async () => {
    let n = 0
    const some = await buildRecommendations({ seeds, wantKeys: [], dismissed: [], variant: 0, discover: async () => { if (n++ === 0) throw new Error('boom'); return lib('Okay', 5) }, isOwned: async () => false })
    expect(some.recommendations.length).toBeGreaterThan(0)
    await expect(buildRecommendations({ seeds, wantKeys: [], dismissed: [], variant: 0, discover: async () => { throw new Error('all down') }, isOwned: async () => false })).rejects.toThrow('all down')
  })

  it('ignores a failing ownership check instead of losing the suggestion', async () => {
    const out = await buildRecommendations({ seeds, wantKeys: [], dismissed: [], variant: 0, discover: async (p) => lib(p.artist ?? 'V', 5), isOwned: async () => { throw new Error('offline') } })
    expect(out.recommendations.length).toBeGreaterThan(0)
  })

  it('returns nothing, without searching, when there is nothing to base it on', async () => {
    let searched = false
    const out = await buildRecommendations({ seeds: [], wantKeys: [], dismissed: [], variant: 0, discover: async () => { searched = true; return [] }, isOwned: async () => false })
    expect(out.recommendations).toEqual([]); expect(searched).toBe(false)
  })

  it('lets a dismissed pick be replaced from the leftovers without searching again', async () => {
    const out = await buildRecommendations({ seeds, wantKeys: [], dismissed: [], variant: 0, discover: async (p) => lib(p.artist ?? 'Various', 8), isOwned: async () => false })
    const first = out.recommendations[0]!
    const again = pickRecommendations(out.pool, composeExclude({ wantKeys: [], dismissed: [first.key], ownedKeys: out.ownedKeys, seeds }), 5)
    expect(again).toHaveLength(5)
    expect(again.map((r) => r.key)).not.toContain(first.key)
  })
})
