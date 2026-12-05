import { LOCAL_OWNER_EMAIL, LOCAL_OWNER_PASSWORD, LOCAL_OWNER_UID } from './emulatorRules'

/**
 * Creates the local test owner in the Auth emulator with a fixed user ID, so the (localized) Firestore rules
 * recognise it. Uses the emulator's admin shortcut, which only exists in the emulator. Safe to run again.
 */
export async function ensureLocalOwner(fetchFn: typeof fetch = fetch, authHost = 'http://127.0.0.1:9099'): Promise<'created' | 'exists'> {
  const res = await fetchFn(`${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ email: LOCAL_OWNER_EMAIL, password: LOCAL_OWNER_PASSWORD, localId: LOCAL_OWNER_UID, returnSecureToken: true }),
  })
  const body = (await res.json().catch(() => ({}))) as { localId?: string; error?: { message?: string } }
  if (res.ok && body.localId === LOCAL_OWNER_UID) return 'created'
  const message = body.error?.message ?? `HTTP ${res.status}`
  if (/DUPLICATE_LOCAL_ID|EMAIL_EXISTS/.test(message)) return 'exists'
  throw new Error(`Could not create the local test owner in the Auth emulator: ${message}`)
}
