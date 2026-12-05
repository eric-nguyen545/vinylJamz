/** What kind of record changed. 'all' means "something big happened (like an import); re-check everything". */
export type ChangeKind = 'album' | 'wantlist' | 'session' | 'gear' | 'place' | 'all'
export interface Change { kind: ChangeKind; id: string }
type Listener = (c: Change) => void

const listeners = new Set<Listener>()

/**
 * Called after a record is saved or deleted. Nothing happens unless the app's auto-publisher is
 * listening, so repositories can call this freely (including in tests).
 */
export function markDirty(kind: Exclude<ChangeKind, 'all'>, id: string): void {
  for (const l of [...listeners]) l({ kind, id })
}

export const markAllDirty = (): void => { for (const l of [...listeners]) l({ kind: 'all', id: '*' }) }

export function onDirty(listener: Listener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const listenerCount = () => listeners.size
