import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BuildResult } from './recommend'

const mocks = vi.hoisted(() => ({
  loadSeeds: vi.fn(),
  loadDismissed: vi.fn(),
  buildRecommendations: vi.fn(),
}))

vi.mock('../firebase/config', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('./recommendRepo', () => ({
  dismissRecommendation: vi.fn(),
  isOwned: vi.fn(),
  loadDismissed: mocks.loadDismissed,
  loadSeeds: mocks.loadSeeds,
  wantKeys: () => [],
}))
vi.mock('./providers/discover', () => ({ createRecommender: () => ({ discover: vi.fn() }) }))
vi.mock('./recommend', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./recommend')>()
  return { ...actual, buildRecommendations: mocks.buildRecommendations }
})

import { useRecommendations } from './useRecommendations'

function Harness() {
  const { state } = useRecommendations('stable-auth-test', [], { token: 'same-token' }, true)
  return <span>{state.status}</span>
}

describe('useRecommendations', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.loadSeeds.mockResolvedValue([])
    mocks.loadDismissed.mockResolvedValue([])
    mocks.buildRecommendations.mockResolvedValue({ recommendations: [], pool: [], ownedKeys: new Set() } satisfies BuildResult)
  })

  it('does not refetch when an equivalent auth object is recreated on render', async () => {
    render(<Harness />)

    await waitFor(() => expect(screen.getByText('ready')).toBeInTheDocument())
    expect(mocks.loadSeeds).toHaveBeenCalledTimes(1)
  })
})
