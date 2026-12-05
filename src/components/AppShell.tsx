import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'
import { AutoPublisher } from './AutoPublisher'
import { getFirebase } from '../firebase/config'
import { ensureDefaultSite } from '../lib/publicDefaults'
import { setPublishStatus } from '../lib/publishStatus'
import { Brand, Sidebar } from './Sidebar'
import { MobileNavigation } from './MobileNavigation'
import { OfflineBanner } from './OfflineBanner'
import { LoadingState } from './States'
import { pageTitle } from '../lib/pageTitle'

export function AppShell() {
  const { pathname } = useLocation()
  const first = useRef(true)
  const { state } = useAuth()
  const uid = state.status === 'owner' ? state.user.uid : null
  const [createdSite, setCreatedSite] = useState(false)

  // First run only: if no sharing settings exist yet, set up the public-by-default site. Existing settings are never changed.
  useEffect(() => {
    if (!uid) return
    let cancelled = false
    ensureDefaultSite(getFirebase().db, uid)
      .then((created) => { if (created && !cancelled) setCreatedSite(true) })
      .catch((e: unknown) => setPublishStatus({ state: 'error', message: e instanceof Error ? e.message : 'Could not set up the public site.' }))
    return () => { cancelled = true }
  }, [uid])

  // On every page change: update the tab title and move focus to the content, so keyboard and
  // screen reader users land at the top of the new page instead of staying on the old link.
  useEffect(() => {
    document.title = pageTitle(pathname)
    if (first.current) { first.current = false; return }
    document.getElementById('main')?.focus()
  }, [pathname])

  return (
    <div className="flex min-h-screen">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-label focus:px-3 focus:py-2 focus:text-label-ink">
        Skip to content
      </a>
      <Sidebar />
      {uid && <AutoPublisher uid={uid} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner />
        {createdSite && (
          <p role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-label/40 bg-label/10 px-4 py-2 text-center text-sm">
            Your public site is on: everything you add is published automatically.
            <Link to="/admin" className="font-semibold text-label underline underline-offset-4">Review in Admin</Link>
            <button type="button" onClick={() => setCreatedSite(false)} className="rounded px-2 text-dust hover:text-paper">Dismiss</button>
          </p>
        )}
        <div className="border-b border-groove bg-sleeve px-4 py-3 md:hidden"><Brand /></div>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-8 outline-none sm:px-8 md:pb-10">
          <Suspense fallback={<LoadingState label="Loading page" />}><Outlet /></Suspense>
        </main>
      </div>
      <MobileNavigation />
    </div>
  )
}
