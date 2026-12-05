/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string
  readonly VITE_OWNER_UID?: string
  readonly VITE_APP_BASE_PATH?: string
  readonly VITE_PUBLIC_APP_URL?: string
  readonly VITE_USE_EMULATORS?: string
  readonly VITE_ALLOW_PROD_IN_DEV?: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}
