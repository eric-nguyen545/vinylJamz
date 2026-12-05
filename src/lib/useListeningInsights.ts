import { useEffect, useState } from 'react'
import { loadListeningInsights, type ListeningInsights } from './insights'

/** Streak and favourite genre. Failures leave `data` null so the rest of the page still renders. */
export function useListeningInsights(uid: string): ListeningInsights | null {
  const [data, setData] = useState<ListeningInsights | null>(null)
  useEffect(() => {
    let cancelled = false
    loadListeningInsights(undefined, uid).then((d) => { if (!cancelled) setData(d) }).catch(() => { /* tiles show a dash */ })
    return () => { cancelled = true }
  }, [uid])
  return data
}
