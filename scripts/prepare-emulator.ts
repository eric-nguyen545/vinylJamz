import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { localizeRules } from '../src/dev/emulatorRules'

/** Writes .emulator/firestore.rules: your rules with the local test owner. Your real rules file is untouched. */
export function prepareEmulatorRules(): void {
  mkdirSync('.emulator', { recursive: true })
  writeFileSync('.emulator/firestore.rules', localizeRules(readFileSync('firestore.rules', 'utf8')))
  console.log('Emulator rules written to .emulator/firestore.rules (owner: local test account).')
}

if (process.argv[1]?.endsWith('prepare-emulator.ts')) prepareEmulatorRules()
