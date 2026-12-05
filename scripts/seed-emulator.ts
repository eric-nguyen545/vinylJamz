import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, connectFirestoreEmulator, getCountFromServer, initializeFirestore } from 'firebase/firestore'
import { LOCAL_OWNER_EMAIL, LOCAL_OWNER_PASSWORD, LOCAL_OWNER_UID, LOCAL_PROJECT_ID } from '../src/dev/emulatorRules'
import { ensureLocalOwner } from '../src/dev/localOwner'
import { seedOwnerData } from '../src/dev/seedRunner'

/**
 * Puts sample data into the LOCAL emulators (never your real project: it only ever talks to 127.0.0.1 and a
 * "demo-" project). Skips if data is already there; --force wipes the emulator first; --soft never fails the dev server.
 */
const force = process.argv.includes('--force')
const soft = process.argv.includes('--soft')
const FIRESTORE = 'http://127.0.0.1:8080'
const AUTH = 'http://127.0.0.1:9099'

async function waitFor(url: string, name: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try { await fetch(url); return } catch { await new Promise((r) => setTimeout(r, 500)) }
  }
  throw new Error(`The ${name} emulator isn't running at ${url}. Start it with "npm run dev" (or "npm run emulators").`)
}

async function main(): Promise<void> {
  await waitFor(AUTH, 'Auth'); await waitFor(FIRESTORE, 'Firestore')
  if (force) {
    // Emulator-only endpoint: clears every document in the local Firestore.
    await fetch(`${FIRESTORE}/emulator/v1/projects/${LOCAL_PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' })
    console.log('Cleared the local Firestore.')
  }
  console.log(`Local test owner: ${await ensureLocalOwner(fetch, AUTH)}`)

  const app = initializeApp({ apiKey: 'demo-api-key', authDomain: `${LOCAL_PROJECT_ID}.firebaseapp.com`, projectId: LOCAL_PROJECT_ID, appId: 'demo-app-id' }, 'seed')
  const auth = getAuth(app)
  connectAuthEmulator(auth, AUTH, { disableWarnings: true })
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)

  const cred = await signInWithEmailAndPassword(auth, LOCAL_OWNER_EMAIL, LOCAL_OWNER_PASSWORD)
  if (cred.user.uid !== LOCAL_OWNER_UID) throw new Error(`The test owner has the wrong ID (${cred.user.uid}); run "npm run dev:fresh" to start clean.`)

  console.log('Signed in as the local test owner.')
  const existing = (await getCountFromServer(collection(db, 'users', LOCAL_OWNER_UID, 'albums'))).data().count
  if (existing > 0 && !force) { console.log(`Local data already exists (${existing} albums), so nothing was added. "npm run dev:fresh" starts over.`); return }

  const s = await seedOwnerData(db, LOCAL_OWNER_UID)
  console.log(`Seeded: ${s.albums} albums, ${s.copies} copies, ${s.reviews} reviews, ${s.wantlist} wantlist items, ${s.listens} listens, ${s.gear} gear items, ${s.places} places, ${s.prices} prices.${s.siteCreated ? ' Public site created.' : ''}`)
  console.log(`\n  Sign in with:  ${LOCAL_OWNER_EMAIL}  /  ${LOCAL_OWNER_PASSWORD}\n  This is test data in the emulator. Your real database is not involved.\n`)
}

main()
  .then(() => process.exit(0))
  .catch((e: unknown) => {
    console.error(`\nSeeding the local data failed: ${e instanceof Error ? e.message : String(e)}\n`)
    if (soft) console.error('The app will start without sample data. Fix the problem and run "npm run emulator:seed:force".\n')
    process.exit(soft ? 0 : 1)
  })
