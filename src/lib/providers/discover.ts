import { z } from 'zod'
import { makeNormalizedKey } from '../normalize'
import type { Candidate } from '../recommend'
import { createDiscogsClient, type DiscogsAuth } from './discogs'
import { cleanName, splitTitle } from './discogsCatalog'
import { list, nnum, str, text } from './lenient'
import { createMusicBrainzProvider } from './musicbrainz'
import { ProviderError, type DiscoveryProvider } from './types'

const strings = z.array(z.unknown()).catch([]).transform((a) => a.filter((x): x is string => typeof x === 'string'))
const row = z.object({
  id: z.number(), master_id: nnum, title: str, year: text, thumb: str, cover_image: str, genre: strings, style: strings,
  community: z.object({ want: nnum, have: nnum }).optional().catch(undefined),
})
const resp = z.object({ results: list(row) })
const https = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : undefined)

/** Discogs master releases for an artist, or for a genre and style, with how many people want each. */
export function createDiscogsDiscovery(client: ReturnType<typeof createDiscogsClient>): DiscoveryProvider {
  return {
    async discover({ artist, genre, style }, limit = 25) {
      const params: Record<string, string> = { type: 'master', per_page: String(Math.min(limit, 50)) }
      if (artist?.trim()) params.artist = artist.trim()
      else if (style || genre) { if (genre) params.genre = genre; if (style) params.style = style }
      else return []
      const parsed = resp.safeParse(await client.raw('database/search', params))
      if (!parsed.success) throw new ProviderError('invalid-response', 'Discogs sent results in an unexpected shape.')
      return parsed.data.results.flatMap<Candidate>((r) => {
        const { artist: a, title } = splitTitle(r.title)
        if (!a || !title) return []
        const master = r.master_id && r.master_id > 0 ? r.master_id : r.id
        const year = Number.parseInt(String(r.year ?? ''), 10)
        return [{
          key: makeNormalizedKey(cleanName(a), title), title, artistNames: [cleanName(a)], primaryArtist: cleanName(a), releaseYear: Number.isFinite(year) && year > 1800 ? year : undefined,
          artworkUrl: https(r.thumb) ?? https(r.cover_image), genres: r.genre, styles: r.style, discogsMasterId: String(master),
          popularity: r.community?.want ?? 0, source: 'discogs',
        }]
      })
    },
  }
}

/** Discogs first when credentials exist; MusicBrainz as the backup, with a callback so the page can say so. */
export function createRecommender(auth: DiscogsAuth | undefined, onFallback?: (why: string) => void): DiscoveryProvider {
  const mb = createMusicBrainzProvider()
  if (!auth) return mb
  const discogs = createDiscogsDiscovery(createDiscogsClient({ auth }))
  return {
    async discover(params, limit) {
      try {
        const r = await discogs.discover(params, limit)
        if (r.length) return r
      } catch (e) { onFallback?.(`${e instanceof Error ? e.message : 'Discogs failed.'} Used MusicBrainz instead.`); return mb.discover(params, limit) }
      return mb.discover(params, limit)
    },
  }
}
