import { BANNER_TEXT, envMode } from '../lib/envMode'

/** A strip across the top whenever the app is not showing live data, so test data is never mistaken for the real thing. */
export function EnvBanner() {
  const mode = envMode(import.meta.env)
  if (mode === 'prod') return null
  const danger = mode === 'prod-in-dev'
  return (
    <p role="note" className={`px-4 py-1.5 text-center text-xs font-semibold ${danger ? 'bg-bad text-black' : 'bg-ok text-black'}`}>{BANNER_TEXT[mode]}</p>
  )
}
