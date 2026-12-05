/** GTIN check digit: valid for 8, 12 (UPC-A), 13 (EAN-13) and 14 digit codes. */
export function isValidGtin(code: string): boolean {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return false
  const digits = code.split('').map(Number)
  const check = digits.pop()!
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === check
}

/** Digits only, and only if the check digit is right. A misread from the camera almost never passes. */
export function normalizeBarcode(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  return isValidGtin(digits) ? digits : null
}

/** A 13-digit EAN starting with 0 is the same product as the 12-digit UPC-A, so try both spellings. */
export function barcodeVariants(code: string): string[] {
  const digits = code.replace(/\D/g, '')
  const out = [digits]
  if (digits.length === 13 && digits.startsWith('0')) out.push(digits.slice(1))
  if (digits.length === 12) out.push(`0${digits}`)
  return out
}

export type ScanErrorKind = 'denied' | 'no-camera' | 'busy' | 'insecure' | 'unsupported' | 'failed'
export class ScanError extends Error {
  kind: ScanErrorKind
  constructor(kind: ScanErrorKind, message: string) { super(message); this.name = 'ScanError'; this.kind = kind }
}

const MESSAGES: Record<ScanErrorKind, string> = {
  denied: 'Camera access was blocked. Allow the camera for this site in your browser settings, then try again, or use a photo instead.',
  'no-camera': 'No camera was found on this device. You can use a photo of the barcode instead, or type the number.',
  busy: 'The camera is being used by another app. Close it and try again.',
  insecure: 'The camera only works on a secure (https) page. Use a photo of the barcode instead, or type the number.',
  unsupported: 'This browser can’t open the camera. Use a photo of the barcode instead, or type the number.',
  failed: 'The camera couldn’t be started. Try again, use a photo, or type the number.',
}

export function toScanError(e: unknown): ScanError {
  if (e instanceof ScanError) return e
  const name = e instanceof Error ? e.name : ''
  const kind: ScanErrorKind = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied'
    : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'no-camera'
    : name === 'NotReadableError' || name === 'AbortError' ? 'busy' : 'failed'
  return new ScanError(kind, MESSAGES[kind])
}
export const scanErrorMessage = (e: unknown) => (e instanceof ScanError ? MESSAGES[e.kind] : MESSAGES.failed)

interface DetectorLike { detect(src: ImageBitmapSource): Promise<{ rawValue: string }[]> }
interface DetectorCtor { new (opts?: { formats?: string[] }): DetectorLike; getSupportedFormats?: () => Promise<string[]> }
const nativeCtor = () => (globalThis as { BarcodeDetector?: DetectorCtor }).BarcodeDetector
const FORMATS = ['ean_13', 'upc_a', 'ean_8']

async function nativeDetector(): Promise<DetectorLike | null> {
  const Native = nativeCtor()
  if (!Native) return null
  const supported = Native.getSupportedFormats ? await Native.getSupportedFormats().catch(() => FORMATS) : FORMATS
  const use = FORMATS.filter((f) => supported.includes(f))
  return use.length ? new Native({ formats: use }) : null
}

async function zxing() {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')])
  const hints = new Map<import('@zxing/library').DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.UPC_A, BarcodeFormat.EAN_8]],
    [DecodeHintType.TRY_HARDER, true],
  ])
  return new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 200 })
}

export type StartScanner = (video: HTMLVideoElement, onResult: (code: string) => void) => Promise<() => void>

/**
 * Opens the rear camera and reports the first valid barcode it sees, then stops by itself.
 * Uses the browser's BarcodeDetector when present and a bundled decoder otherwise.
 * Returns a function that stops the camera. Nothing is recorded or uploaded.
 */
export const startScanner: StartScanner = async (video, onResult) => {
  if (!window.isSecureContext) throw new ScanError('insecure', MESSAGES.insecure)
  if (!navigator.mediaDevices?.getUserMedia) throw new ScanError('unsupported', MESSAGES.unsupported)
  let stream: MediaStream
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false }) }
  catch (e) { throw toScanError(e) }

  let stopped = false
  let cleanup: () => void = () => {}
  const stop = () => {
    if (stopped) return
    stopped = true
    cleanup()
    stream.getTracks().forEach((t) => t.stop())
    video.srcObject = null
  }
  try {
    video.srcObject = stream
    video.setAttribute('playsinline', 'true')
    await video.play().catch(() => { /* autoplay can be refused; the stream is still decoded */ })
    let found = false
    const accept = (raw: string) => {
      if (found || stopped) return
      const code = normalizeBarcode(raw)
      if (!code) return
      found = true
      stop()
      onResult(code)
    }
    const detector = await nativeDetector()
    if (detector) {
      const timer = setInterval(() => { void detector.detect(video).then((r) => r.forEach((x) => accept(x.rawValue))).catch(() => { /* frame not ready */ }) }, 250)
      cleanup = () => clearInterval(timer)
    } else {
      const reader = await zxing()
      const controls = await reader.decodeFromStream(stream, video, (result) => { if (result) accept(result.getText()) })
      cleanup = () => controls.stop()
      if (stopped) controls.stop()
    }
  } catch (e) { stop(); throw toScanError(e) }
  return stop
}

/** Reads a barcode from a photo (the fallback when the live camera isn't available). */
export async function decodeImageFile(file: File): Promise<string | null> {
  try {
    const detector = await nativeDetector()
    if (detector) {
      for (const r of await detector.detect(await createImageBitmap(file))) { const c = normalizeBarcode(r.rawValue); if (c) return c }
    }
  } catch { /* fall through to the bundled decoder */ }
  const url = URL.createObjectURL(file)
  try { return normalizeBarcode((await (await zxing()).decodeFromImageUrl(url)).getText()) } catch { return null } finally { URL.revokeObjectURL(url) }
}
