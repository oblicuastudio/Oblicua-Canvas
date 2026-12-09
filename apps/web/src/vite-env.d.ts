/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL del servidor de sync (`wss://…`). Por defecto, `ws://localhost:8787` (ADR 0036). */
  readonly VITE_OBLICUA_SYNC_URL?: string;
}
