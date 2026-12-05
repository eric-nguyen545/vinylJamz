/** The test owner that the seed script creates in the Auth emulator. */
export const LOCAL_OWNER_UID = 'local-owner'
export const LOCAL_OWNER_EMAIL = 'owner@local.test'
export const LOCAL_OWNER_PASSWORD = 'localpass123'
export const LOCAL_PROJECT_ID = 'demo-vinyl-archive'

/**
 * Makes a copy of firestore.rules for the emulator: the same rules, but the owner is the local test owner
 * instead of you. Your real file is never changed. Throws if the owner line isn't found, so a copy that
 * still trusts the real owner can never be produced by accident.
 */
export function localizeRules(rules: string, ownerUid = LOCAL_OWNER_UID): string {
  const pattern = /(return request\.auth != null && request\.auth\.uid == )'[^']*'/
  if (!pattern.test(rules)) throw new Error('Could not find the isOwner() check in firestore.rules, so the emulator copy was not created.')
  return rules.replace(pattern, `$1'${ownerUid}'`)
}
