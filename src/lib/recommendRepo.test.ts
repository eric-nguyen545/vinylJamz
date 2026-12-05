import { describe, expect, it } from 'vitest'
import { stableAlbumId } from './albumsRepo'
import { candidateKey, type Candidate } from './recommend'
import { recommendationToAlbum, wantKeys } from './recommendRepo'
import { albumInputSchema } from './schemas'

const cand = (over: Partial<Candidate> = {}): Candidate => ({
  key: candidateKey('John Coltrane', 'Blue Train'), title: 'Blue Train', artistNames: ['John Coltrane'], primaryArtist: 'John Coltrane', releaseYear: 1958,
  artworkUrl: 'https://i.discogs.com/t.jpg', genres: ['Jazz'], styles: ['Hard Bop'], discogsMasterId: '1234', popularity: 5000, source: 'discogs', ...over,
})

describe('wantKeys', () => {
  it('builds lookup keys from wantlist snapshots and skips incomplete ones', () => {
    const keys = wantKeys([{ albumTitle: 'Blue Train', primaryArtist: 'John Coltrane' }, { albumTitle: 'No artist' }, { primaryArtist: 'No title' }, {}])
    expect(keys).toEqual([candidateKey('John Coltrane', 'Blue Train')])
  })
  it('matches a suggestion despite case, accents and a leading "The"', () => {
    expect(wantKeys([{ albumTitle: 'ABBEY ROAD', primaryArtist: 'The Béatles' }])[0]).toBe(candidateKey('Beatles', 'Abbey Road'))
  })
})

describe('recommendationToAlbum', () => {
  it('makes a valid album-level record that carries its provider ID', () => {
    const a = recommendationToAlbum(cand())
    expect(albumInputSchema.safeParse(a).success).toBe(true)
    expect(a).toMatchObject({ title: 'Blue Train', primaryArtist: 'John Coltrane', releaseYear: 1958, genres: ['Jazz'], styles: ['Hard Bop'], discogsMasterId: '1234', owned: false, copyCount: 0 })
    expect(a.metadataSources).toEqual(['discogs', 'recommendation'])
    expect(a.normalizedKey).toBe(candidateKey('John Coltrane', 'Blue Train'))
    expect(a.tracklist).toEqual([])
  })
  it('uses the same stable ID as the add-album flow, so the two can never create duplicates', () => {
    expect(stableAlbumId(recommendationToAlbum(cand()))).toBe('dcm_1234')
    expect(stableAlbumId(recommendationToAlbum(cand({ discogsMasterId: undefined, musicBrainzReleaseGroupId: '11111111-2222-4333-8444-555555555555', source: 'musicbrainz' })))).toBe('mbrg_11111111-2222-4333-8444-555555555555')
  })
  it('refuses unsafe artwork links instead of storing them', () => {
    expect(() => recommendationToAlbum(cand({ artworkUrl: 'javascript:alert(1)' }))).toThrow()
  })
  it('falls back to the primary artist when no artist list is given', () => {
    expect(recommendationToAlbum(cand({ artistNames: [] })).artistNames).toEqual(['John Coltrane'])
  })
})
