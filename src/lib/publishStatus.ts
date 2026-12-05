import { useSyncExternalStore } from 'react'

export interface PublishStatus { state: 'idle' | 'pending' | 'publishing' | 'error'; at?: number; message?: string; pending?: number }

let status: PublishStatus = { state: 'idle' }
const subs = new Set<() => void>()

export function setPublishStatus(next: PublishStatus): void {
  status = next
  subs.forEach((s) => s())
}
export const getPublishStatus = () => status

/** The auto-publisher's progress, for showing "Published 2 minutes ago" or an error in Admin. */
export function usePublishStatus(): PublishStatus {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb) } }, getPublishStatus, getPublishStatus)
}
