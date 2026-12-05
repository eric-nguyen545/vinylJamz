import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('firebase/firestore', async (orig) => ({ ...(await orig<typeof import('firebase/firestore')>()), ...(await import('../test/fakeFirestore')).fakeFirestore }))

import { commits, put, read, reset, store } from '../test/fakeFirestore'
import { createDefaultSiteIfMissing, ensureDefaultSite } from './publicDefaults'
import { allPublicFieldOptions, allPublicSections, defaultSharingSettings, sharingSettingsSchema } from './schemas'

const DB = {} as never
const album = (title: string) => ({ title, sortTitle: title.toLowerCase(), artistNames: ['A'], primaryArtist: 'A', genres: [], owned: true, copyCount: 1, archived: false })
const sharingAt = (uid: string) => read(`users/${uid}/settings/sharing`)
const publicShares = () => [...store.keys()].filter((k) => /^publicCollections\/[^/]+$/.test(k))

beforeEach(() => reset())

describe('the default site', () => {
  it('is public, with every section and field on and every item visible', () => {
    const s = defaultSharingSettings('f'.repeat(32))
    expect(s).toMatchObject({ mode: 'public', publicByDefault: true, hidden: { albums: [], wantlist: [], gear: [], places: [] } })
    expect(s.sections).toEqual(allPublicSections)
    expect(s.fieldOptions).toEqual(allPublicFieldOptions)
    expect(Object.values(s.sections).every(Boolean)).toBe(true)
    expect(Object.values(s.fieldOptions).every(Boolean)).toBe(true)
    expect(sharingSettingsSchema.safeParse(s).success).toBe(true)
  })
  it('does not share the same hidden list between sites', () => {
    const a = defaultSharingSettings('a'.repeat(32)), b = defaultSharingSettings('b'.repeat(32))
    a.hidden.albums.push('x')
    expect(b.hidden.albums).toEqual([])
  })
  it('gives each parsed legacy setting its own lists too', () => {
    const a = sharingSettingsSchema.parse({ shareId: 'c'.repeat(32) }), b = sharingSettingsSchema.parse({ shareId: 'd'.repeat(32) })
    a.hidden.albums.push('x')
    expect(b.hidden.albums).toEqual([])
  })
  it('treats settings saved before this existed as private-by-default, so nothing new becomes public', () => {
    const old = sharingSettingsSchema.parse({ shareId: 'c'.repeat(32), enabled: true })
    expect(old.publicByDefault).toBe(false)
    expect(old.hidden).toEqual({ albums: [], wantlist: [], gear: [], places: [] })
    expect(old.mode).toBe('unlisted')
  })
})

describe('createDefaultSiteIfMissing', () => {
  const deps = (existing: unknown) => {
    const calls: string[] = []
    return { calls, d: {
      load: async () => (existing ? sharingSettingsSchema.parse(existing) : null),
      save: async () => { calls.push('save') }, publish: async () => { calls.push('publish') }, newShareId: () => 'd'.repeat(32),
    } }
  }
  it('creates, saves and publishes when nothing exists, in that order', async () => {
    const { calls, d } = deps(null)
    expect((await createDefaultSiteIfMissing(d))?.mode).toBe('public')
    expect(calls).toEqual(['save', 'publish'])
  })
  it('never touches settings that already exist, including a private choice', async () => {
    const { calls, d } = deps({ shareId: 'e'.repeat(32), mode: 'off' })
    expect(await createDefaultSiteIfMissing(d)).toBeNull()
    expect(calls).toEqual([])
  })
})

describe('ensureDefaultSite (against the stand-in database)', () => {
  it('on first run, creates the settings and publishes everything the owner has', async () => {
    put('users/first/albums/a1', album('Kind of Blue')); put('users/first/albums/a2', album('Blue Train'))
    put('users/first/gear/g1', { name: 'Deck', category: 'turntable' })
    const created = await ensureDefaultSite(DB, 'first')
    expect(created?.mode).toBe('public')
    const saved = sharingAt('first')!
    expect(saved).toMatchObject({ mode: 'public', publicByDefault: true })
    const share = saved.shareId as string
    expect(read(`publicCollections/${share}`)).toMatchObject({ enabled: true, sections: allPublicSections })
    expect(read('publicSite/main')).toMatchObject({ enabled: true, shareId: share })
    expect(read(`publicCollections/${share}/albums/a1`)?.title).toBe('Kind of Blue')
    expect(read(`publicCollections/${share}/albums/a2`)?.title).toBe('Blue Train')
    expect(read(`publicCollections/${share}/gear/g1`)?.name).toBe('Deck')
  })
  it('leaves a saved private choice alone and publishes nothing', async () => {
    put('users/keeps/settings/sharing', { shareId: 'a'.repeat(32), mode: 'off', displayName: 'Mine', sections: { ...allPublicSections }, fieldOptions: { ...allPublicFieldOptions }, publicByDefault: false, hidden: { albums: [], wantlist: [], gear: [], places: [] } })
    put('users/keeps/albums/a1', album('Secret'))
    expect(await ensureDefaultSite(DB, 'keeps')).toBeNull()
    expect(sharingAt('keeps')).toMatchObject({ mode: 'off', publicByDefault: false })
    expect(publicShares()).toEqual([]); expect(read('publicSite/main')).toBeUndefined(); expect(commits).toHaveLength(0)
  })
  it('creates only one site when asked twice at once (for example by two pages)', async () => {
    const [a, b] = await Promise.all([ensureDefaultSite(DB, 'twice'), ensureDefaultSite(DB, 'twice')])
    expect(a).toBe(b)
    expect(publicShares()).toHaveLength(1)
    expect((sharingAt('twice')!.shareId as string)).toBe(a!.shareId)
  })
})
