import { describe, expect, it } from 'vitest'
import { listenerCount, markAllDirty, markDirty, onDirty, type Change } from './publishQueue'
import { allPublicSections, emptyHidden, type SharingSettings } from './schemas'
import { isAlbumPublic, isGearPublic, isListenPublic, isPlacePublic, isWantPublic, selectionFor, type OwnerData } from './publicRepo'

describe('publishQueue', () => {
  it('delivers changes to listeners until they unsubscribe', () => {
    const got: Change[] = []
    const off = onDirty((c) => got.push(c))
    markDirty('album', 'a'); markAllDirty()
    off(); markDirty('album', 'b')
    expect(got).toEqual([{ kind: 'album', id: 'a' }, { kind: 'all', id: '*' }])
  })
  it('is harmless when nobody is listening', () => {
    const before = listenerCount()
    expect(() => markDirty('gear', 'x')).not.toThrow()
    expect(listenerCount()).toBe(before)
  })
  it('keeps working if one listener unsubscribes while changes are being delivered', () => {
    const got: string[] = []
    const offFirst = onDirty(() => { offFirst(); got.push('first') })
    const offSecond = onDirty(() => got.push('second'))
    markDirty('album', 'a')
    expect(got).toEqual(['first', 'second'])
    offSecond()
  })
})

describe('what is public by default', () => {
  const base: Pick<SharingSettings, 'mode' | 'sections' | 'hidden'> = { mode: 'public', sections: { ...allPublicSections }, hidden: { albums: [], wantlist: [], gear: [], places: [] } }
  const owned = { owned: true, archived: false }
  it('shows owned, unarchived, unhidden albums', () => {
    expect(isAlbumPublic(base, owned, 'a')).toBe(true)
    expect(isAlbumPublic(base, { owned: false, archived: false }, 'a')).toBe(false)
    expect(isAlbumPublic(base, { owned: true, archived: true }, 'a')).toBe(false)
    expect(isAlbumPublic(base, null, 'a')).toBe(false)
    expect(isAlbumPublic({ ...base, hidden: { ...base.hidden, albums: ['a'] } }, owned, 'a')).toBe(false)
    expect(isAlbumPublic({ ...base, sections: { ...base.sections, collection: false } }, owned, 'a')).toBe(false)
    expect(isAlbumPublic({ ...base, mode: 'off' }, owned, 'a')).toBe(false)
  })
  it('follows each section switch and hidden list', () => {
    expect(isWantPublic(base, true, 'w')).toBe(true); expect(isWantPublic({ ...base, hidden: { ...base.hidden, wantlist: ['w'] } }, true, 'w')).toBe(false); expect(isWantPublic(base, false, 'w')).toBe(false)
    expect(isGearPublic(base, true, 'g')).toBe(true); expect(isGearPublic({ ...base, sections: { ...base.sections, gear: false } }, true, 'g')).toBe(false)
    expect(isPlacePublic(base, { latitude: 1, longitude: 2 }, 'p')).toBe(true); expect(isPlacePublic(base, {}, 'p')).toBe(false); expect(isPlacePublic({ ...base, hidden: { ...base.hidden, places: ['p'] } }, { latitude: 1, longitude: 2 }, 'p')).toBe(false)
  })
  it('shows a listen only when its album is public and the journal is on', () => {
    expect(isListenPublic(base, true)).toBe(true); expect(isListenPublic(base, false)).toBe(false)
    expect(isListenPublic({ ...base, sections: { ...base.sections, journal: false } }, true)).toBe(false)
  })
})

describe('selectionFor', () => {
  const data = {
    albums: [{ id: 'a1' }, { id: 'a2' }], wantlist: [{ id: 'w1' }, { id: 'w2' }], gear: [{ id: 'g1' }],
    locations: [{ id: 'p1', latitude: 1, longitude: 2 }, { id: 'p2' }, { id: 'p3', latitude: 3, longitude: 4 }],
  } as unknown as OwnerData
  const picked = { albums: ['only'], wantlist: [], gear: [], places: [] }
  it('is everything except the hidden items, and only places that have a position', () => {
    const sel = selectionFor({ publicByDefault: true, hidden: { albums: ['a2'], wantlist: ['w1'], gear: [], places: ['p3'] } }, data, picked)
    expect(sel).toEqual({ albums: ['a1'], wantlist: ['w2'], gear: ['g1'], places: ['p1'] })
  })
  it('is exactly the picked items when not public by default', () => {
    expect(selectionFor({ publicByDefault: false, hidden: { ...emptyHidden } }, data, picked)).toBe(picked)
  })
})
