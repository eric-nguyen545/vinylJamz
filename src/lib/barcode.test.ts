import { describe, expect, it } from 'vitest'
import { ScanError, barcodeVariants, isValidGtin, normalizeBarcode, scanErrorMessage, toScanError } from './barcode'

describe('isValidGtin', () => {
  it('accepts real EAN-13, UPC-A and EAN-8 codes', () => {
    for (const ok of ['4006381333931', '036000291452', '0036000291452', '96385074']) expect(isValidGtin(ok), ok).toBe(true)
  })
  it('rejects a wrong check digit, which is what a camera misread looks like', () => {
    for (const bad of ['4006381333932', '036000291453', '96385075', '074646393214']) expect(isValidGtin(bad), bad).toBe(false)
  })
  it('rejects wrong lengths and non-digits', () => {
    for (const bad of ['', '123', '40063813339', '40063813339311', 'ABCDEFGHIJKLM', '4006381 33931']) expect(isValidGtin(bad), bad).toBe(false)
  })
})

describe('normalizeBarcode', () => {
  it('strips spaces and dashes before checking', () => {
    expect(normalizeBarcode('4 006381 333931')).toBe('4006381333931')
    expect(normalizeBarcode('0-36000-29145-2')).toBe('036000291452')
  })
  it('ignores things that are not product barcodes (a Code 128 label, a misread)', () => {
    expect(normalizeBarcode('HELLO123')).toBeNull()
    expect(normalizeBarcode('4006381333930')).toBeNull()
    expect(normalizeBarcode('')).toBeNull()
  })
})

describe('barcodeVariants', () => {
  it('offers the UPC-A and EAN-13 spellings of the same product', () => {
    expect(barcodeVariants('036000291452')).toEqual(['036000291452', '0036000291452'])
    expect(barcodeVariants('0036000291452')).toEqual(['0036000291452', '036000291452'])
  })
  it('has one spelling for codes that do not start with 0', () => {
    expect(barcodeVariants('4006381333931')).toEqual(['4006381333931'])
    expect(barcodeVariants('96385074')).toEqual(['96385074'])
  })
  it('cleans formatting first', () => { expect(barcodeVariants('0 36000 29145 2')[0]).toBe('036000291452') })
})

describe('camera errors', () => {
  const named = (name: string) => Object.assign(new Error('x'), { name })
  it('maps browser errors to a kind and a plain-language message', () => {
    expect(toScanError(named('NotAllowedError')).kind).toBe('denied')
    expect(toScanError(named('NotFoundError')).kind).toBe('no-camera')
    expect(toScanError(named('NotReadableError')).kind).toBe('busy')
    expect(toScanError(named('SomethingElse')).kind).toBe('failed')
    expect(toScanError(named('NotAllowedError')).message).toMatch(/blocked/i)
  })
  it('passes scan errors through and always offers a way forward', () => {
    const e = new ScanError('insecure', 'x')
    expect(toScanError(e)).toBe(e)
    expect(scanErrorMessage(e)).toMatch(/photo|type the number/)
    expect(scanErrorMessage('weird')).toMatch(/try again/i)
  })
})
