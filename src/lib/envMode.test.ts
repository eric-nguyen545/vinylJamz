import { describe, expect, it } from 'vitest'
import { assertSafeEnvironment, envMode } from './envMode'

describe('envMode', () => {
  it('knows which data the app is using', () => {
    expect(envMode({ DEV: true, VITE_USE_EMULATORS: 'true' })).toBe('emulator')
    expect(envMode({ DEV: true })).toBe('prod-in-dev')
    expect(envMode({ DEV: false })).toBe('prod')
    expect(envMode({ DEV: true, VITE_USE_EMULATORS: 'false' })).toBe('prod-in-dev')
  })
})

describe('assertSafeEnvironment', () => {
  it('lets the dev server run against the local emulators', () => {
    expect(() => assertSafeEnvironment({ DEV: true, VITE_USE_EMULATORS: 'true' })).not.toThrow()
  })
  it('stops the dev server from using the real database unless you opted in', () => {
    expect(() => assertSafeEnvironment({ DEV: true })).toThrow(/REAL database/)
    expect(() => assertSafeEnvironment({ DEV: true, VITE_ALLOW_PROD_IN_DEV: 'false' })).toThrow(/npm run dev/)
    expect(() => assertSafeEnvironment({ DEV: true, VITE_ALLOW_PROD_IN_DEV: 'yes' })).toThrow()
  })
  it('allows the real database from the dev server only with the explicit override', () => {
    expect(() => assertSafeEnvironment({ DEV: true, VITE_ALLOW_PROD_IN_DEV: 'true' })).not.toThrow()
  })
  it('never lets a built site be pointed at local emulators', () => {
    expect(() => assertSafeEnvironment({ DEV: false, VITE_USE_EMULATORS: 'true' })).toThrow(/production build/)
  })
  it('leaves a normal production build alone', () => {
    expect(() => assertSafeEnvironment({ DEV: false })).not.toThrow()
  })
})
