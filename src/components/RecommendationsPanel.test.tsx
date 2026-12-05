import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Recommendation, SeedAlbum } from '../lib/recommend'
import type { RecState } from '../lib/useRecommendations'

const hook = vi.hoisted(() => ({ state: null as unknown, refresh: vi.fn(), dismiss: vi.fn(), markAdded: vi.fn() }))
const repo = vi.hoisted(() => ({ add: vi.fn() }))
vi.mock('../lib/useRecommendations', () => ({ useRecommendations: () => ({ state: hook.state, refresh: hook.refresh, dismiss: hook.dismiss, markAdded: hook.markAdded }) }))
vi.mock('../lib/usePricingSettings', () => ({ usePricingSettings: () => ({ settings: { discogsToken: 'tok_1234567890' }, reload: vi.fn() }) }))
vi.mock('../lib/recommendRepo', () => ({ addRecommendationToWantlist: repo.add }))
vi.mock('../firebase/config', () => ({ getFirebase: () => ({ db: {} }) }))

import { WantlistExistsError } from '../lib/wantlistRepo'
import { RecommendationsPanel } from './RecommendationsPanel'

const seed: SeedAlbum = { id: 's', title: 'Kind of Blue', primaryArtist: 'Miles Davis', genres: ['Jazz'], styles: ['Modal'], origin: 'listen', weight: 1 }
const rec = (n: number, over: Partial<Recommendation> = {}): Recommendation => ({
  key: `k${n}`, title: `Album ${n}`, artistNames: [`Artist ${n}`], primaryArtist: `Artist ${n}`, releaseYear: 1960 + n, genres: ['Jazz'], styles: [], popularity: 1200 * n, source: 'discogs', score: 2,
  query: { kind: n % 2 ? 'artist' : 'style', artist: `Artist ${n}`, genre: 'Jazz', style: 'Modal', seed, weight: 1 }, ...over,
})
const ready = (recs: Recommendation[], over: Partial<RecState> = {}): RecState => ({ status: 'ready', recs, seeds: [seed], error: null, notice: null, ...over })
const show = (onAdded = vi.fn()) => { render(<MemoryRouter><RecommendationsPanel uid="u" wants={[]} onAdded={onAdded} /></MemoryRouter>); return onAdded }

describe('RecommendationsPanel', () => {
  beforeEach(() => { vi.clearAllMocks(); hook.state = ready([1, 2, 3, 4, 5].map((n) => rec(n))) })

  it('shows five suggestions, each with a reason and where it came from', () => {
    show()
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    expect(screen.getByText(/Based on your five latest listens/)).toBeInTheDocument()
    const first = screen.getAllByRole('listitem')[0]!
    expect(within(first).getByRole('heading', { name: 'Album 1' })).toBeInTheDocument()
    expect(within(first).getByText(/Because you listened to “Kind of Blue”/)).toBeInTheDocument()
    expect(within(first).getByText(/More by Artist 1/)).toBeInTheDocument()
    expect(within(first).getByText(/Discogs, 1,200 want this/)).toBeInTheDocument()
  })

  it('adds one to the wantlist, then tells the list and the page', async () => {
    repo.add.mockResolvedValueOnce({ albumId: 'a', wantId: 'w' })
    const onAdded = show()
    await userEvent.click(screen.getByRole('button', { name: 'Add Album 2 to wantlist' }))
    await waitFor(() => expect(hook.markAdded).toHaveBeenCalledWith(expect.objectContaining({ key: 'k2' })))
    expect(repo.add).toHaveBeenCalledWith({}, 'u', expect.objectContaining({ title: 'Album 2' }))
    expect(onAdded).toHaveBeenCalled()
  })

  it('explains a failed add on that card and keeps it in the list', async () => {
    repo.add.mockRejectedValueOnce(new WantlistExistsError())
    show()
    await userEvent.click(screen.getByRole('button', { name: 'Add Album 3 to wantlist' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Already on your wantlist.')
    expect(hook.markAdded).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Album 3' })).toBeInTheDocument()
  })

  it('lets you dismiss a suggestion', async () => {
    show()
    await userEvent.click(screen.getByRole('button', { name: 'Not interested in Album 4' }))
    expect(hook.dismiss).toHaveBeenCalledWith(expect.objectContaining({ key: 'k4' }))
  })

  it('links to the add page with the album pre-searched, for choosing an exact pressing', () => {
    show()
    const link = screen.getByRole('link', { name: 'Choose a pressing of Album 1' })
    expect(link).toHaveAttribute('href', `/collection/add?dest=wantlist&q=${encodeURIComponent('Artist 1 Album 1')}`)
  })

  it('refreshes on request and is disabled while working', async () => {
    const { unmount } = render(<MemoryRouter><RecommendationsPanel uid="u" wants={[]} onAdded={vi.fn()} /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: 'Show different ones' }))
    expect(hook.refresh).toHaveBeenCalledTimes(1)
    unmount()
    hook.state = { status: 'loading', recs: [], seeds: [], error: null, notice: null }
    show()
    expect(screen.getByRole('button', { name: 'Finding…' })).toBeDisabled()
    expect(screen.getByText('Looking for records you might like…')).toBeInTheDocument()
  })

  it('says what to do when there is nothing to base suggestions on', () => {
    hook.state = ready([], { seeds: [] })
    show()
    expect(screen.getByText(/Log a few listens or add something to your wantlist/)).toBeInTheDocument()
  })

  it('says so when there is nothing new, and offers to try again', () => {
    hook.state = ready([])
    show()
    expect(screen.getByText(/Nothing new to suggest/)).toBeInTheDocument()
  })

  it('tells you when it switched to the backup source, and surfaces errors with a retry', async () => {
    hook.state = ready([rec(1)], { notice: 'Discogs rejected your credentials. Used MusicBrainz instead.' })
    const first = render(<MemoryRouter><RecommendationsPanel uid="u" wants={[]} onAdded={vi.fn()} /></MemoryRouter>)
    expect(screen.getByRole('status')).toHaveTextContent(/Used MusicBrainz instead/)
    first.unmount()
    hook.state = { status: 'error', recs: [], seeds: [], error: 'Network down', notice: null }
    show()
    expect(screen.getByRole('alert')).toHaveTextContent('Network down')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(hook.refresh).toHaveBeenCalled()
  })
})
