import { useEffect } from 'react'
import { getFirebase } from '../firebase/config'
import { publishChanges, type SyncResult } from '../lib/publicSync'
import { onDirty, type Change } from '../lib/publishQueue'
import { setPublishStatus } from '../lib/publishStatus'

/** How long to wait after the last save before publishing, so a burst of edits becomes one update. */
export const PUBLISH_DELAY_MS = 4000

type Publish = (changes: Change[]) => Promise<SyncResult>

/**
 * Keeps the public site up to date: whenever something is saved or deleted, publishes just that change
 * a few seconds later. Renders nothing. A failed publish is kept and retried together with the next change.
 */
export function AutoPublisher({ uid, publish }: { uid: string; publish?: Publish }) {
  useEffect(() => {
    const send: Publish = publish ?? ((changes) => publishChanges(getFirebase().db, uid, changes))
    const pending = new Map<string, Change>()
    let timer: ReturnType<typeof setTimeout> | undefined
    let busy = false

    const run = async () => {
      timer = undefined
      if (busy) { timer = setTimeout(() => { void run() }, PUBLISH_DELAY_MS); return }
      const batch = [...pending.values()]
      pending.clear()
      if (!batch.length) return
      busy = true
      setPublishStatus({ state: 'publishing', pending: batch.length })
      try {
        const r = await send(batch)
        setPublishStatus({ state: 'idle', at: Date.now(), message: r.skipped ? 'Auto-publish is off for the current sharing settings.' : undefined })
      } catch (e) {
        for (const c of batch) pending.set(c.kind === 'all' ? 'all:*' : `${c.kind}:${c.id}`, c)
        setPublishStatus({ state: 'error', message: e instanceof Error ? e.message : 'Could not update the public site.', pending: pending.size })
      } finally { busy = false }
    }

    const flushNow = () => { if (timer) { clearTimeout(timer); timer = undefined } if (pending.size) void run() }
    const onHide = () => { if (document.visibilityState === 'hidden') flushNow() }
    document.addEventListener('visibilitychange', onHide)

    const off = onDirty((c) => {
      pending.set(c.kind === 'all' ? 'all:*' : `${c.kind}:${c.id}`, c)
      setPublishStatus({ state: 'pending', pending: pending.size })
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => { void run() }, PUBLISH_DELAY_MS)
    })
    return () => { off(); document.removeEventListener('visibilitychange', onHide); if (timer) clearTimeout(timer) }
  }, [uid, publish])
  return null
}
