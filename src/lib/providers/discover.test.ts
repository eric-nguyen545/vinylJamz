import { describe, expect, it, vi } from 'vitest'
import { createDiscogsClient } from './discogs'
import { createDiscogsDiscovery, createRecommender } from './discover'
import { createMusicBrainzProvider } from './musicbrainz'
import { ProviderError } from './types'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
const fetchOf = (...responses: Array<Response | Error>) => {
  const urls: string[] = []
  const fn = (async (u: RequestInfo | URL) => { urls.push(String(u)); const r = responses.shift(); if (!r) throw new Error('unexpected request'); if (r instanceof Error) throw r; return r }) as unknown as typeof fetch
  return { fn, urls }
}
const discogsWith = (...r: Array<Response | Error>) => { const f = fetchOf(...r); return { discovery: createDiscogsDiscovery(createDiscogsClient({ auth: { token: 'tok_1234567890' }, fetchFn: f.fn })), urls: f.urls } }
const decoded = (u: string) => decodeURIComponent(u.replace(/\+/g, ' '))

describe('Discogs discovery', () => {
  const rows = { results: [
    { id: 1, master_id: 1, title: 'John Coltrane - Blue Train', year: '1958', thumb: 'https://i.discogs.com/t.jpg', genre: ['Jazz'], style: ['Hard Bop'], community: { want: 5400, have: 9000 } },
    { id: 2, master_id: 0, title: 'Nirvana (2) - Odd One', year: '1990', genre: ['Rock'], style: [], community: { want: 3 } },
    { id: 3, title: 'No separator here' }, { nope: true },
  ] }
  it('searches masters by artist and maps results to candidates', async () => {
    const { discovery, urls } = discogsWith(json(rows))
    const out = await discovery.discover({ artist: 'John Coltrane' })
    expect(urls[0]).toContain('type=master'); expect(decoded(urls[0]!)).toContain('artist=John Coltrane')
    expect(out).toHaveLength(2)
    expect(out[0]).toMatchObject({ title: 'Blue Train', primaryArtist: 'John Coltrane', releaseYear: 1958, genres: ['Jazz'], styles: ['Hard Bop'], discogsMasterId: '1', popularity: 5400, source: 'discogs', artworkUrl: 'https://i.discogs.com/t.jpg' })
    expect(out[1]).toMatchObject({ primaryArtist: 'Nirvana', discogsMasterId: '2' })
  })
  it('searches by genre and style when there is no artist', async () => {
    const { discovery, urls } = discogsWith(json({ results: [] }))
    await discovery.discover({ genre: 'Jazz', style: 'Modal' })
    expect(decoded(urls[0]!)).toContain('genre=Jazz'); expect(decoded(urls[0]!)).toContain('style=Modal')
  })
  it('returns nothing without making a request when given nothing to search for', async () => {
    const { discovery, urls } = discogsWith()
    expect(await discovery.discover({})).toEqual([]); expect(urls).toEqual([])
  })
  it('refuses non-http artwork and reports a bad response', async () => {
    const { discovery } = discogsWith(json({ results: [{ id: 1, title: 'A - B', thumb: 'javascript:alert(1)' }] }))
    expect((await discovery.discover({ artist: 'A' }))[0]!.artworkUrl).toBeUndefined()
    await expect(discogsWith(json([1, 2])).discovery.discover({ artist: 'A' })).rejects.toBeInstanceOf(ProviderError)
  })
})

describe('MusicBrainz discovery (backup)', () => {
  const groups = { 'release-groups': [
    { id: 'g1', title: 'Giant Steps', score: 100, 'first-release-date': '1960-02-04', 'artist-credit': [{ name: 'John Coltrane' }], tags: [{ name: 'jazz', count: 9 }, { name: 'hard bop', count: 20 }, { name: 'sax', count: 1 }, { name: 'extra', count: 0 }] },
    { id: 'g2', title: 'No artist', 'artist-credit': [] }, { id: 'g3' },
  ] }
  const mbWith = (...r: Array<Response | Error>) => { const f = fetchOf(...r); return { mb: createMusicBrainzProvider({ fetchFn: f.fn, sleep: async () => {}, now: () => 0, minIntervalMs: 0 }), urls: f.urls } }
  it('looks up albums by artist, excluding compilations and live albums', async () => {
    const { mb, urls } = mbWith(json(groups))
    const out = await mb.discover({ artist: 'John Coltrane' })
    const q = decoded(urls[0]!)
    expect(q).toContain('artistname:"John Coltrane"'); expect(q).toContain('primarytype:album'); expect(q).toContain('NOT secondarytype:compilation'); expect(q).toContain('NOT secondarytype:live')
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ title: 'Giant Steps', primaryArtist: 'John Coltrane', releaseYear: 1960, musicBrainzReleaseGroupId: 'g1', source: 'musicbrainz', popularity: 10 })
    expect(out[0]!.genres).toEqual(['hard bop', 'jazz', 'sax'])
    expect(out[0]!.artworkUrl).toContain('/release-group/g1/front-250')
  })
  it('looks up albums by tag, preferring the style', async () => {
    const { mb, urls } = mbWith(json({ 'release-groups': [] }))
    await mb.discover({ genre: 'Jazz', style: 'Hard Bop' })
    expect(decoded(urls[0]!)).toContain('tag:"hard bop"')
    expect(await createMusicBrainzProvider().discover({})).toEqual([])
  })
})

describe('recommender fallback', () => {
  it('uses MusicBrainz alone without Discogs credentials', () => {
    expect(typeof createRecommender(undefined).discover).toBe('function')
  })
  it('says why it switched to MusicBrainz when Discogs fails', async () => {
    const notes: string[] = []
    const f = vi.fn(async (u: RequestInfo | URL) => (String(u).includes('discogs') ? json({}, 401) : json({ 'release-groups': [{ id: 'g1', title: 'T', 'artist-credit': [{ name: 'A' }] }] }))) as unknown as typeof fetch
    vi.stubGlobal('fetch', f)
    try {
      const out = await createRecommender({ token: 'tok_1234567890' }, (w) => notes.push(w)).discover({ artist: 'A' })
      expect(out[0]!.source).toBe('musicbrainz')
      expect(notes[0]).toMatch(/rejected your credentials.*MusicBrainz/)
    } finally { vi.unstubAllGlobals() }
  })
  it('falls back quietly when Discogs simply has no results', async () => {
    const notes: string[] = []
    const f = vi.fn(async (u: RequestInfo | URL) => (String(u).includes('discogs') ? json({ results: [] }) : json({ 'release-groups': [{ id: 'g1', title: 'T', 'artist-credit': [{ name: 'A' }] }] }))) as unknown as typeof fetch
    vi.stubGlobal('fetch', f)
    try {
      expect((await createRecommender({ token: 'tok_1234567890' }, (w) => notes.push(w)).discover({ artist: 'A' }))[0]!.source).toBe('musicbrainz')
      expect(notes).toEqual([])
    } finally { vi.unstubAllGlobals() }
  })
})
