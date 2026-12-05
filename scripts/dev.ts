import { spawn } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { prepareEmulatorRules } from './prepare-emulator'

/**
 * `npm run dev`: starts the local Firebase emulators, seeds test data the first time, then starts the
 * app pointed at them. Local data is saved on exit and restored next time. `--fresh` starts over.
 */
const DIR = '.emulator-data'
const META = `${DIR}/firebase-export-metadata.json`

prepareEmulatorRules()
const fresh = process.argv.includes('--fresh')
// A folder without export metadata is a leftover from an interrupted run; start clean rather than fail.
if (fresh || (existsSync(DIR) && !existsSync(META))) rmSync(DIR, { recursive: true, force: true })

const inner = 'npm run emulator:seed -- --soft && vite --mode emulator'
const args = ['firebase', 'emulators:exec', '--config', 'firebase.emulator.json', '--project', 'demo-vinyl-archive', '--only', 'auth,firestore',
  ...(existsSync(META) ? ['--import', DIR] : []), '--export-on-exit', DIR, JSON.stringify(inner)]

if (process.argv.includes('--dry-run')) { console.log(`Would run: npx ${args.join(' ')}`); process.exit(0) }

console.log(existsSync(META) ? 'Restoring your saved local test data.' : 'No saved local data yet; test data will be created.')
// Ctrl+C is meant for the child processes; stay alive until they have saved the data and exited.
process.on('SIGINT', () => { /* the child handles it */ })
const child = spawn('npx', args, { stdio: 'inherit', shell: true })
child.on('exit', (code) => process.exit(code ?? 0))
