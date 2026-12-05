import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AutoPublisher, PUBLISH_DELAY_MS } from './AutoPublisher'
import { listenerCount, markAllDirty, markDirty, type Change } from '../lib/publishQueue'
import { getPublishStatus, setPublishStatus } from '../lib/publishStatus'
import type { SyncResult } from '../lib/publicSync'

const ok: SyncResult = { written: 1, deleted: 0, skipped: false }
type Publish = (changes: Change[]) => Promise<SyncResult>
const fn = () => vi.fn<Publish>(async () => ok)
beforeEach(() => { vi.useFakeTimers(); setPublishStatus({ state: 'idle' }) })
afterEach(() => { vi.useRealTimers() })
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

describe('AutoPublisher', () => {
  it('waits for a quiet moment, then publishes a burst of saves as one update', async () => {
    const publish = fn()
    render(<AutoPublisher uid="u" publish={publish} />)
    markDirty('album', 'a1'); markDirty('album', 'a1'); markDirty('gear', 'g1')
    await wait(PUBLISH_DELAY_MS - 1)
    expect(publish).not.toHaveBeenCalled()
    expect(getPublishStatus()).toMatchObject({ state: 'pending', pending: 2 })
    await wait(1)
    expect(publish).toHaveBeenCalledTimes(1)
    expect(publish.mock.calls[0]![0]).toEqual([{ kind: 'album', id: 'a1' }, { kind: 'gear', id: 'g1' }])
    expect(getPublishStatus().state).toBe('idle')
    expect(getPublishStatus().at).toBeTypeOf('number')
  })

  it('restarts the wait with every new save', async () => {
    const publish = fn()
    render(<AutoPublisher uid="u" publish={publish} />)
    markDirty('album', 'a1'); await wait(3000)
    markDirty('album', 'a2'); await wait(3000)
    expect(publish).not.toHaveBeenCalled()
    await wait(1000)
    expect(publish).toHaveBeenCalledTimes(1)
    expect(publish.mock.calls[0]![0]).toHaveLength(2)
  })

  it('does nothing when nothing is saved', async () => {
    const publish = fn()
    render(<AutoPublisher uid="u" publish={publish} />)
    await wait(PUBLISH_DELAY_MS * 3)
    expect(publish).not.toHaveBeenCalled()
  })

  it('passes a full re-check through', async () => {
    const publish = fn()
    render(<AutoPublisher uid="u" publish={publish} />)
    markAllDirty(); await wait(PUBLISH_DELAY_MS)
    expect(publish.mock.calls[0]![0]).toEqual([{ kind: 'all', id: '*' }])
  })

  it('keeps a failed update and sends it again with the next change', async () => {
    const publish = vi.fn<Publish>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(ok)
    render(<AutoPublisher uid="u" publish={publish} />)
    markDirty('album', 'a1'); await wait(PUBLISH_DELAY_MS)
    expect(getPublishStatus()).toMatchObject({ state: 'error', message: 'offline' })
    markDirty('gear', 'g1'); await wait(PUBLISH_DELAY_MS)
    expect(publish).toHaveBeenCalledTimes(2)
    expect(publish.mock.calls[1]![0]).toEqual([{ kind: 'album', id: 'a1' }, { kind: 'gear', id: 'g1' }])
    expect(getPublishStatus().state).toBe('idle')
  })

  it('does not run two updates at once; changes made meanwhile follow in the next one', async () => {
    let finish: () => void = () => {}
    const publish = vi.fn<Publish>(() => new Promise<SyncResult>((res) => { finish = () => res(ok) }))
    render(<AutoPublisher uid="u" publish={publish} />)
    markDirty('album', 'a1'); await wait(PUBLISH_DELAY_MS)
    expect(publish).toHaveBeenCalledTimes(1)
    markDirty('album', 'a2'); await wait(PUBLISH_DELAY_MS)
    expect(publish).toHaveBeenCalledTimes(1)
    finish(); await wait(PUBLISH_DELAY_MS)
    expect(publish).toHaveBeenCalledTimes(2)
    expect(publish.mock.calls[1]![0]).toEqual([{ kind: 'album', id: 'a2' }])
  })

  it('publishes right away when the tab is hidden, so a quick close does not lose the change', async () => {
    const publish = fn()
    render(<AutoPublisher uid="u" publish={publish} />)
    markDirty('album', 'a1')
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0) })
    expect(publish).toHaveBeenCalledTimes(1)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  })

  it('stops listening and cancels a pending update when it is removed', async () => {
    const publish = fn()
    const { unmount } = render(<AutoPublisher uid="u" publish={publish} />)
    const before = listenerCount()
    markDirty('album', 'a1')
    unmount()
    expect(listenerCount()).toBe(before - 1)
    await wait(PUBLISH_DELAY_MS * 2)
    expect(publish).not.toHaveBeenCalled()
  })

  it('reports when the sharing settings mean nothing was published', async () => {
    render(<AutoPublisher uid="u" publish={async () => ({ written: 0, deleted: 0, skipped: true })} />)
    markDirty('album', 'a1'); await wait(PUBLISH_DELAY_MS)
    expect(getPublishStatus().message).toMatch(/off/)
  })
})
