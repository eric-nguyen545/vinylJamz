import { describe, expect, it } from 'vitest'
import { cumulativeInvestment, currenciesIn, gearByCategory, gearWithoutPrice, genrePie, investmentTotals, purchasePoints, undatedCount } from './stats'

const copies = [
  { albumId: 'a', purchasePrice: 20, currency: 'USD', purchaseDate: '2025-01-05' },
  { albumId: 'b', purchasePrice: 30, currency: 'USD', purchaseDate: '2025-03-20' },
  { albumId: 'c', purchasePrice: 15, currency: 'EUR', purchaseDate: '2025-03-02' },
  { albumId: 'd', purchasePrice: 10, currency: 'USD' },
  { albumId: 'e' },
]
const gear = [
  { category: 'turntable', purchasePrice: 300, currency: 'USD', purchaseDate: '2025-02-14' },
  { category: 'speakers', purchasePrice: 500, currency: 'USD', purchaseDate: '2025-02-20' },
  { category: 'cables', purchasePrice: 25.5, currency: 'USD' },
  { category: 'accessories' },
  { category: 'amplifier', purchasePrice: 200, currency: 'EUR', purchaseDate: '2025-05-01' },
]

describe('investmentTotals', () => {
  it('splits records and gear per currency and never mixes currencies', () => {
    const t = investmentTotals(copies, gear)
    expect(t.find((r) => r.currency === 'USD')).toEqual({ currency: 'USD', records: 60, gear: 825.5, total: 885.5, recordCopies: 3, gearItems: 3 })
    expect(t.find((r) => r.currency === 'EUR')).toEqual({ currency: 'EUR', records: 15, gear: 200, total: 215, recordCopies: 1, gearItems: 1 })
    expect(t).toHaveLength(2)
  })
  it('lists currencies with the most-used first', () => { expect(currenciesIn(copies, gear)).toEqual(['USD', 'EUR']) })
  it('counts unpriced gear so it can be disclosed', () => { expect(gearWithoutPrice(gear)).toBe(1) })
  it('handles no data', () => { expect(investmentTotals([], [])).toEqual([]) })
})

describe('gearByCategory', () => {
  it('totals per category in one currency, largest first', () => {
    expect(gearByCategory(gear, 'USD')).toEqual([{ category: 'speakers', total: 500, items: 1 }, { category: 'turntable', total: 300, items: 1 }, { category: 'cables', total: 25.5, items: 1 }])
  })
})

describe('genrePie', () => {
  it('counts each album once under its first genre so slices sum to the collection', () => {
    const p = genrePie([{ genres: ['Jazz', 'Bop'] }, { genres: ['jazz'] }, { genres: ['Rock', 'Jazz'] }, { genres: [] }, { genres: ['  '] }])
    expect(p.reduce((n, s) => n + s.count, 0)).toBe(5)
    expect(p[0]).toEqual({ name: 'Jazz', count: 2 })
    expect(p).toContainEqual({ name: 'No genre', count: 2 })
  })
  it('merges the tail into Other past the top N', () => {
    const albums = ['A', 'B', 'C', 'D', 'E'].flatMap((g, i) => Array.from({ length: 5 - i }, () => ({ genres: [g] })))
    const p = genrePie(albums, 3)
    expect(p.map((s) => s.name)).toEqual(['A', 'B', 'C', 'Other'])
    expect(p.at(-1)!.count).toBe(3)
  })
})

describe('cumulativeInvestment', () => {
  it('builds running totals, fills empty months, and keeps records and gear separate', () => {
    const s = cumulativeInvestment(copies, gear, 'USD')
    expect(s.map((x) => x.month)).toEqual(['2025-01', '2025-02', '2025-03'])
    expect(s[0]).toEqual({ month: '2025-01', records: 20, gear: 0, total: 20 })
    expect(s[1]).toEqual({ month: '2025-02', records: 20, gear: 800, total: 820 })
    expect(s[2]).toEqual({ month: '2025-03', records: 50, gear: 800, total: 850 })
  })
  it('fills gaps between purchases', () => {
    const s = cumulativeInvestment([{ purchasePrice: 10, currency: 'USD', purchaseDate: '2025-01-01' }, { purchasePrice: 5, currency: 'USD', purchaseDate: '2025-04-01' }], [], 'USD')
    expect(s.map((x) => x.total)).toEqual([10, 10, 10, 15])
  })
  it('crosses year boundaries and returns nothing for an empty currency', () => {
    const s = cumulativeInvestment([{ purchasePrice: 1, currency: 'USD', purchaseDate: '2024-12-31' }, { purchasePrice: 1, currency: 'USD', purchaseDate: '2025-02-01' }], [], 'USD')
    expect(s.map((x) => x.month)).toEqual(['2024-12', '2025-01', '2025-02'])
    expect(cumulativeInvestment(copies, gear, 'JPY')).toEqual([])
  })
  it('counts priced items with no usable date', () => {
    expect(undatedCount(copies, 'USD')).toBe(1)
    expect(undatedCount(gear, 'USD')).toBe(1)
  })
})

describe('purchasePoints', () => {
  it('returns dated, priced purchases in one currency in date order with titles', () => {
    const pts = purchasePoints(copies, (id) => `Album ${id}`, 'USD')
    expect(pts.map((p) => [p.date, p.price, p.title])).toEqual([['2025-01-05', 20, 'Album a'], ['2025-03-20', 30, 'Album b']])
    expect(pts[0]!.t).toBeLessThan(pts[1]!.t)
  })
})

import { decadeGroups, genreGroups, genreGroupsAll, purchasesByMonth, ratingGroups } from './stats'

describe('groups that carry the albums behind each value', () => {
  const albums = [
    { id: 'a', genres: ['Jazz', 'Bop'], releaseYear: 1959 }, { id: 'b', genres: ['jazz'], releaseYear: 1961 }, { id: 'c', genres: ['Rock'], releaseYear: 1969 },
    { id: 'd', genres: [], releaseYear: undefined }, { id: 'e', genres: ['Funk'], releaseYear: 1975 },
  ]
  it('lists the albums in each pie slice, matching the counts', () => {
    const g = genreGroups(albums)
    expect(g.find((x) => x.name === 'Jazz')).toMatchObject({ count: 2, ids: ['a', 'b'] })
    expect(g.find((x) => x.name === 'No genre')).toMatchObject({ count: 1, ids: ['d'] })
    for (const slice of g) expect(slice.ids).toHaveLength(slice.count)
  })
  it('merges the tail into Other and keeps every album accounted for', () => {
    const many = ['A', 'B', 'C', 'D', 'E'].flatMap((g, i) => Array.from({ length: 5 - i }, (_, j) => ({ id: `${g}${j}`, genres: [g] })))
    const g = genreGroups(many, 2)
    expect(g.map((x) => x.name)).toEqual(['A', 'B', 'Other'])
    expect(g.at(-1)!.ids.sort()).toEqual(['C0', 'C1', 'C2', 'D0', 'D1', 'E0'])
    expect(g.reduce((n, x) => n + x.count, 0)).toBe(many.length)
  })
  it('keeps genrePie compatible with the grouped version', () => {
    expect(genrePie(albums)).toEqual(genreGroups(albums).map(({ name, count }) => ({ name, count })))
  })
  it('ranks every genre with the albums that have it (an album can appear under several)', () => {
    const g = genreGroupsAll(albums)
    expect(g[0]).toEqual({ name: 'jazz', count: 2, ids: ['a', 'b'] })
    expect(g.find((x) => x.name === 'bop')!.ids).toEqual(['a'])
  })
  it('lists albums per decade and the ones with no year', () => {
    const d = decadeGroups(albums)
    expect(d.rows.map((r) => [r.decade, r.ids])).toEqual([['1950s', ['a']], ['1960s', ['b', 'c']], ['1970s', ['e']]])
    expect(d.missing).toBe(1); expect(d.missingIds).toEqual(['d'])
  })
  it('lists albums per rating bucket, ignoring unrated ones', () => {
    const r = ratingGroups([{ id: 'a', rating: 9.5 }, { id: 'b', rating: 9.1 }, { id: 'c', rating: 10 }, { id: 'd', rating: 3 }, { id: 'e' }])
    expect(r[9]).toEqual({ bucket: '9–10', count: 3, ids: ['a', 'b', 'c'] })
    expect(r[3]!.ids).toEqual(['d'])
    expect(r.reduce((n, x) => n + x.count, 0)).toBe(4)
  })
  it('lists what was bought each month in one currency', () => {
    const copies = [{ albumId: 'a', purchasePrice: 20, currency: 'USD', purchaseDate: '2025-01-05' }, { albumId: 'b', purchasePrice: 9, currency: 'EUR', purchaseDate: '2025-01-09' }, { albumId: 'c', purchasePrice: 15, currency: 'USD', purchaseDate: '2025-02-01' }, { albumId: 'd', purchasePrice: 5, currency: 'USD' }]
    const gear = [{ name: 'Cartridge', category: 'cartridge', purchasePrice: 100, currency: 'USD', purchaseDate: '2025-01-20' }]
    const m = purchasesByMonth(copies, gear, 'USD')
    expect([...m.keys()]).toEqual(['2025-01', '2025-02'])
    expect(m.get('2025-01')).toEqual({ records: [{ albumId: 'a', price: 20 }], gear: [{ name: 'Cartridge', price: 100 }] })
    expect(m.get('2025-02')!.records).toEqual([{ albumId: 'c', price: 15 }])
  })
})
