import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Camera, ImageUp, X } from 'lucide-react'
import { decodeImageFile, scanErrorMessage, startScanner, type StartScanner } from '../lib/barcode'

interface Props {
  onDetected: (code: string) => void
  onClose: () => void
  /** Injected in tests; the real camera scanner by default. */
  start?: StartScanner
  decodeFile?: (file: File) => Promise<string | null>
}

/** Live camera preview that stops itself after one good read. Photos work as a fallback. */
export function BarcodeScanner({ onDetected, onClose, start = startScanner, decodeFile = decodeImageFile }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting')
  const [message, setMessage] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const found = useEffectEvent((code: string) => { try { navigator.vibrate?.(60) } catch { /* not supported */ } onDetected(code) })

  useEffect(() => {
    const el = video.current
    if (!el) return
    let cancelled = false
    let stop: (() => void) | undefined
    start(el, (code) => { if (!cancelled) found(code) })
      .then((s) => { if (cancelled) s(); else { stop = s; setStatus('scanning') } })
      .catch((e: unknown) => { if (!cancelled) { setStatus('error'); setMessage(scanErrorMessage(e)) } })
    return () => { cancelled = true; stop?.() }
  }, [attempt, start])

  async function onPhoto(file: File | undefined) {
    if (!file) return
    setMessage(null)
    const code = await decodeFile(file)
    if (code) onDetected(code)
    else { setStatus('error'); setMessage('No barcode was found in that photo. Try a closer, well-lit shot, or type the number.') }
  }

  return (
    <section aria-label="Barcode scanner" className="rounded-2xl border border-groove bg-sleeve p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-medium"><Camera aria-hidden className="size-5 text-label" /> Scan a barcode</h3>
        <button type="button" onClick={onClose} aria-label="Close scanner" className="rounded-md p-2 hover:bg-sleeve-hi"><X aria-hidden className="size-5" /></button>
      </div>
      <div className="relative mt-3 overflow-hidden rounded-xl bg-black">
        <video ref={video} muted playsInline className={`aspect-video w-full object-cover ${status === 'error' ? 'hidden' : ''}`} />
        {status === 'scanning' && <div aria-hidden className="pointer-events-none absolute inset-x-[12%] inset-y-[28%] rounded-lg border-2 border-label/80" />}
        {status === 'error' && <div className="flex aspect-video items-center justify-center p-6 text-center text-sm text-dust">Camera not available</div>}
      </div>
      {status === 'starting' && <p role="status" className="mt-3 text-sm text-dust">Starting the camera…</p>}
      {status === 'scanning' && <p role="status" className="mt-3 text-sm text-dust">Hold the barcode inside the frame. It scans by itself.</p>}
      {message && <p role="alert" className="mt-3 text-sm text-bad">{message}</p>}
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        {status === 'error' && <button type="button" onClick={() => { setStatus('starting'); setMessage(null); setAttempt((n) => n + 1) }} className="rounded-lg bg-sleeve-hi px-3 py-1.5 font-medium hover:bg-groove">Try the camera again</button>}
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-sleeve-hi px-3 py-1.5 font-medium hover:bg-groove focus-within:outline-2">
          <ImageUp aria-hidden className="size-4" /> Use a photo instead
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = '' }} />
        </label>
      </div>
      <p className="mt-2 text-xs text-dust">The camera image stays on your device. Nothing is recorded or uploaded.</p>
    </section>
  )
}
