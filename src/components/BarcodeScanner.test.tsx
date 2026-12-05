import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BarcodeScanner } from './BarcodeScanner'
import { ScanError, type StartScanner } from '../lib/barcode'

/** A fake camera: lets the test decide when a code is "seen", and records whether it was stopped. */
function fakeCamera() {
  let emit: (code: string) => void = () => {}
  const stop = vi.fn()
  const start: StartScanner = vi.fn(async (_video, onResult) => { emit = onResult; return stop })
  return { start, stop, see: (code: string) => emit(code) }
}

describe('BarcodeScanner', () => {
  it('starts the camera, says it is scanning, and reports a detected code', async () => {
    const cam = fakeCamera(); const onDetected = vi.fn()
    render(<BarcodeScanner start={cam.start} onDetected={onDetected} onClose={() => {}} />)
    expect(screen.getByText('Starting the camera…')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText(/Hold the barcode inside the frame/)).toBeInTheDocument())
    cam.see('4006381333931')
    expect(onDetected).toHaveBeenCalledWith('4006381333931')
  })

  it('stops the camera when it is closed or removed', async () => {
    const cam = fakeCamera()
    const { unmount } = render(<BarcodeScanner start={cam.start} onDetected={() => {}} onClose={() => {}} />)
    await waitFor(() => expect(screen.getByText(/Hold the barcode/)).toBeInTheDocument())
    unmount()
    expect(cam.stop).toHaveBeenCalledTimes(1)
  })

  it('stops a camera that finished starting after the panel was already closed', async () => {
    let resolve: (s: () => void) => void = () => {}
    const stop = vi.fn()
    const start: StartScanner = () => new Promise((r) => { resolve = r })
    const { unmount } = render(<BarcodeScanner start={start} onDetected={() => {}} onClose={() => {}} />)
    unmount()
    resolve(stop)
    await waitFor(() => expect(stop).toHaveBeenCalledTimes(1))
  })

  it('explains a camera problem and offers to retry', async () => {
    const start = vi.fn<StartScanner>().mockRejectedValueOnce(new ScanError('denied', 'x'))
    const cam = fakeCamera()
    start.mockImplementationOnce(cam.start)
    render(<BarcodeScanner start={start} onDetected={() => {}} onClose={() => {}} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/blocked/i)
    await userEvent.click(screen.getByRole('button', { name: 'Try the camera again' }))
    await waitFor(() => expect(screen.getByText(/Hold the barcode/)).toBeInTheDocument())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('reads a barcode from a photo, and says so when there is none', async () => {
    const onDetected = vi.fn()
    const decodeFile = vi.fn().mockResolvedValueOnce('036000291452').mockResolvedValueOnce(null)
    render(<BarcodeScanner start={fakeCamera().start} decodeFile={decodeFile} onDetected={onDetected} onClose={() => {}} />)
    const input = screen.getByLabelText(/Use a photo instead/) as HTMLInputElement
    await userEvent.upload(input, new File(['x'], 'a.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(onDetected).toHaveBeenCalledWith('036000291452'))
    await userEvent.upload(input, new File(['x'], 'b.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/No barcode was found/)
    expect(onDetected).toHaveBeenCalledTimes(1)
  })

  it('has a labelled close button and a privacy note', () => {
    const onClose = vi.fn()
    render(<BarcodeScanner start={fakeCamera().start} onDetected={() => {}} onClose={onClose} />)
    expect(screen.getByText(/stays on your device/)).toBeInTheDocument()
    screen.getByRole('button', { name: 'Close scanner' }).click()
    expect(onClose).toHaveBeenCalled()
  })
})
