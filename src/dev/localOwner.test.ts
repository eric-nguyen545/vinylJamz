import { describe, expect, it, vi } from 'vitest'
import { LOCAL_OWNER_EMAIL, LOCAL_OWNER_UID } from './emulatorRules'
import { ensureLocalOwner } from './localOwner'

const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

describe('ensureLocalOwner', () => {
  it('creates the owner with the fixed ID using the emulator admin shortcut', async () => {
    const f = reply({ localId: LOCAL_OWNER_UID, email: LOCAL_OWNER_EMAIL })
    expect(await ensureLocalOwner(f)).toBe('created')
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit]
    expect(url).toContain('127.0.0.1:9099'); expect(url).toContain('accounts:signUp')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer owner')
    expect(JSON.parse(init.body as string)).toMatchObject({ localId: LOCAL_OWNER_UID, email: LOCAL_OWNER_EMAIL })
  })
  it('treats an already-existing owner as fine, so running it again is safe', async () => {
    expect(await ensureLocalOwner(reply({ error: { message: 'DUPLICATE_LOCAL_ID' } }, 400))).toBe('exists')
    expect(await ensureLocalOwner(reply({ error: { message: 'EMAIL_EXISTS' } }, 400))).toBe('exists')
  })
  it('reports any other problem clearly', async () => {
    await expect(ensureLocalOwner(reply({ error: { message: 'UNEXPECTED_PARAMETER : User ID' } }, 400))).rejects.toThrow(/UNEXPECTED_PARAMETER/)
    await expect(ensureLocalOwner(reply('nope', 500))).rejects.toThrow(/Could not create the local test owner/)
  })
  it('only ever talks to the local emulator by default', async () => {
    const f = reply({ localId: LOCAL_OWNER_UID })
    await ensureLocalOwner(f)
    expect(((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string])[0]).toMatch(/^http:\/\/127\.0\.0\.1:/)
  })
})
