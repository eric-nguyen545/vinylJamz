/// <reference types="node" />
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadEnv } from 'vite'
import { LOCAL_OWNER_UID, localizeRules } from './emulatorRules'

const real = readFileSync('firestore.rules', 'utf8')
const ownerOf = (rules: string) => rules.match(/request\.auth != null && request\.auth\.uid == '([^']*)'/)?.[1]

describe('localizeRules', () => {
  const local = localizeRules(real)
  it('swaps only the owner, so the emulator tests the same rules as production', () => {
    expect(ownerOf(local)).toBe(LOCAL_OWNER_UID)
    const a = real.split('\n'), b = local.split('\n')
    expect(b).toHaveLength(a.length)
    expect(b.filter((line, i) => line !== a[i])).toHaveLength(ownerOf(real) === LOCAL_OWNER_UID ? 0 : 1)
  })
  it('leaves no trace of your real owner ID in the emulator copy', () => {
    const original = ownerOf(real)!
    if (original !== LOCAL_OWNER_UID) expect(local).not.toContain(original)
  })
  it('works for the template placeholder too', () => {
    expect(ownerOf(localizeRules(real.replace(/(uid == )'[^']*'/, "$1'REPLACE_WITH_OWNER_UID'")))).toBe(LOCAL_OWNER_UID)
  })
  it('refuses to produce a copy if the owner check cannot be found', () => {
    expect(() => localizeRules('rules_version = "2"; service cloud.firestore {}')).toThrow(/isOwner/)
  })
  it('keeps every other rule intact', () => {
    for (const must of ['match /users/{uid}/{document=**}', 'allow read, write: if false;', 'function sectionOn', 'match /publicSite/{id}']) expect(local).toContain(must)
  })
})

describe('local environment file', () => {
  const emulatorEnv = readFileSync('.env.emulator', 'utf8')
  it('uses a throwaway demo project and the local owner, and contains nothing that looks like a real key', () => {
    expect(emulatorEnv).toMatch(/^VITE_USE_EMULATORS=true$/m)
    expect(emulatorEnv).toMatch(/^VITE_FIREBASE_PROJECT_ID=demo-/m)
    expect(emulatorEnv).toMatch(/^VITE_OWNER_UID=local-owner$/m)
    expect(emulatorEnv).not.toMatch(/AIza/)
  })
  it('overrides production settings when Vite loads it in emulator mode', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vinyl-env-'))
    writeFileSync(join(dir, '.env'), 'VITE_FIREBASE_PROJECT_ID=my-real-project\nVITE_FIREBASE_API_KEY=real-looking-key\nVITE_OWNER_UID=real-owner\nVITE_USE_EMULATORS=false\n')
    writeFileSync(join(dir, '.env.emulator'), emulatorEnv)
    const e = loadEnv('emulator', dir, 'VITE_')
    expect(e.VITE_USE_EMULATORS).toBe('true')
    expect(e.VITE_FIREBASE_PROJECT_ID).toBe('demo-vinyl-archive')
    expect(e.VITE_FIREBASE_API_KEY).toBe('demo-api-key')
    expect(e.VITE_OWNER_UID).toBe('local-owner')
    // And the normal modes still see production values.
    expect(loadEnv('development', dir, 'VITE_').VITE_FIREBASE_PROJECT_ID).toBe('my-real-project')
  })
  it('is committed to git, while real .env files stay ignored', () => {
    const ignore = readFileSync('.gitignore', 'utf8')
    expect(ignore).toContain('!.env.emulator')
    expect(ignore).toMatch(/^\.env$/m)
    expect(ignore).toContain('.emulator-data/')
  })
})
