import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, RefreshCw, X } from 'lucide-react'
import { getFirebase } from '../firebase/config'
import { WantlistExistsError } from '../lib/wantlistRepo'
import { authFromSettings } from '../lib/providers/discogs'
import { reasonText, type Recommendation } from '../lib/recommend'
import { addRecommendationToWantlist } from '../lib/recommendRepo'
import { useRecommendations } from '../lib/useRecommendations'
import { usePricingSettings } from '../lib/usePricingSettings'
import type { StoredWant } from '../lib/wantlistRepo'
import { AlbumArtwork } from './AlbumArtwork'
import { ErrorState } from './States'

interface Props { uid: string; wants: StoredWant[] | null; onAdded: () => Promise<void> | void }

export function RecommendationsPanel({ uid, wants, onAdded }: Props) {
  const { settings } = usePricingSettings(uid)
  const auth = authFromSettings(settings)
  const { state, refresh, dismiss, markAdded } = useRecommendations(uid, wants, auth, settings !== null)
  const [adding, setAdding] = useState<string | null>(null)
  const [problems, setProblems] = useState<Record<string, string>>({})

  async function add(rec: Recommendation) {
    setAdding(rec.key); setProblems((p) => { const n = { ...p }; delete n[rec.key]; return n })
    try {
      await addRecommendationToWantlist(getFirebase().db, uid, rec)
      markAdded(rec)
      await onAdded()
    } catch (e) {
      setProblems((p) => ({ ...p, [rec.key]: e instanceof WantlistExistsError ? 'Already on your wantlist.' : e instanceof Error ? e.message : 'Could not add it.' }))
    } finally { setAdding(null) }
  }

  const busy = state.status === 'loading'
  const noBasis = state.status === 'ready' && state.seeds.length === 0

  return (
    <section aria-labelledby="rec-h" className="mb-10 rounded-2xl bg-sleeve p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="rec-h" className="text-xl font-medium">Recommended for you</h2>
          <p className="text-sm text-dust">Based on your five latest listens and what’s on your wantlist.</p>
        </div>
        <button type="button" onClick={refresh} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-sleeve-hi px-3 py-1.5 text-sm font-medium hover:bg-groove disabled:opacity-50">
          <RefreshCw aria-hidden className={`size-4 ${busy ? 'animate-spin motion-reduce:animate-none' : ''}`} /> {busy ? 'Finding…' : 'Show different ones'}
        </button>
      </div>

      {state.notice && <p role="status" className="mt-3 rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm">{state.notice}</p>}
      {state.status === 'error' && <div className="mt-4"><ErrorState title="Couldn’t find recommendations" message={state.error ?? 'Something went wrong.'} onRetry={refresh} /></div>}
      {busy && state.recs.length === 0 && <p role="status" className="mt-4 text-dust">Looking for records you might like…</p>}
      {noBasis && <p className="mt-4 text-dust">Log a few listens or add something to your wantlist, and suggestions will appear here.</p>}
      {state.status === 'ready' && !noBasis && state.recs.length === 0 && <p className="mt-4 text-dust">Nothing new to suggest right now. Try “Show different ones”.</p>}

      {state.recs.length > 0 && (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {state.recs.map((r) => {
            const why = reasonText(r)
            return (
              <li key={r.key} className="flex flex-col rounded-xl bg-ink p-3">
                <AlbumArtwork url={r.artworkUrl} title={r.title} artist={r.primaryArtist} className="rounded-md ring-1 ring-groove" />
                <h3 className="mt-3 line-clamp-2 font-medium">{r.title}</h3>
                <p className="truncate text-sm text-dust">{r.primaryArtist}{r.releaseYear ? `, ${r.releaseYear}` : ''}</p>
                <p className="mt-2 text-xs"><span className="text-paper">{why.headline}.</span> <span className="text-dust">{why.detail}.</span></p>
                <p className="mt-1 text-[11px] text-dust">
                  {r.source === 'discogs' ? 'Discogs' : 'MusicBrainz'}{r.source === 'discogs' && r.popularity > 0 ? `, ${r.popularity.toLocaleString()} want this` : ''}
                </p>
                {problems[r.key] && <p role="alert" className="mt-2 text-xs text-bad">{problems[r.key]}</p>}
                <div className="mt-auto flex flex-col gap-2 pt-3 text-sm">
                  <button type="button" disabled={adding !== null} onClick={() => void add(r)} aria-label={`Add ${r.title} to wantlist`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-label px-3 py-1.5 font-semibold text-label-ink disabled:opacity-50"><Plus aria-hidden className="size-4" />{adding === r.key ? 'Adding…' : 'Add to wantlist'}</button>
                  <Link to={`/collection/add?dest=wantlist&q=${encodeURIComponent(`${r.primaryArtist} ${r.title}`)}`} className="rounded-lg bg-sleeve-hi px-3 py-1.5 text-center font-medium hover:bg-groove" aria-label={`Choose a pressing of ${r.title}`}>Choose pressing</Link>
                  <button type="button" onClick={() => dismiss(r)} aria-label={`Not interested in ${r.title}`} className="inline-flex items-center justify-center gap-1 rounded-lg px-3 py-1 text-dust hover:bg-sleeve-hi hover:text-paper"><X aria-hidden className="size-3.5" /> Not interested</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-4 text-xs text-dust">Suggestions come from {auth ? 'Discogs, with MusicBrainz as backup' : 'MusicBrainz (add Discogs credentials in Settings for better matches)'}. Adding one saves the album now; choose the exact pressing whenever you like.</p>
    </section>
  )
}
