export interface EnvFlags { DEV?: boolean; VITE_USE_EMULATORS?: string; VITE_ALLOW_PROD_IN_DEV?: string }
export type EnvMode = 'emulator' | 'prod-in-dev' | 'prod'

/**
 * Which data the app is talking to.
 *   emulator     local Firebase emulators with test data (npm run dev)
 *   prod-in-dev  the dev server pointed at the real database (only with an explicit override)
 *   prod         a built site
 */
export function envMode(e: EnvFlags): EnvMode {
  if (e.VITE_USE_EMULATORS === 'true') return 'emulator'
  return e.DEV ? 'prod-in-dev' : 'prod'
}

/**
 * Throws if the setup could change the live site by accident. The dev server refuses to use the real
 * database unless you ran `npm run dev:prod` on purpose, and a built site can never be pointed at emulators.
 */
export function assertSafeEnvironment(e: EnvFlags): void {
  if (!e.DEV && e.VITE_USE_EMULATORS === 'true') {
    throw new Error('This is a production build but VITE_USE_EMULATORS is on, so it would try to use local emulators. Remove VITE_USE_EMULATORS from the build settings.')
  }
  if (envMode(e) === 'prod-in-dev' && e.VITE_ALLOW_PROD_IN_DEV !== 'true') {
    throw new Error('The dev server is set up to use your REAL database, so it was stopped to protect the live site. Run "npm run dev" to use local test data instead, or "npm run dev:prod" if you really mean to edit production.')
  }
}

export const BANNER_TEXT: Record<Exclude<EnvMode, 'prod'>, string> = {
  emulator: 'Local test data. Nothing you do here reaches your live site.',
  'prod-in-dev': 'DEV SERVER CONNECTED TO PRODUCTION DATA. Anything you change here changes the live site.',
}
