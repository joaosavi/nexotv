import { ref } from 'vue'

export const DOCS_URL = 'https://github.com/joaosavi/nexotv#readme'

/** Running version, from GET /health. Empty until it answers. */
export const version = ref('')

fetch('/health', { cache: 'no-store' })
  .then(r => (r.ok ? r.json() : null))
  .then(d => { if (d && typeof d.version === 'string') version.value = d.version })
  .catch(() => { /* the version line stays hidden */ })

/** Where the addon lives: the page origin, the backend port in dev. */
export function backendOrigin(): string {
  return import.meta.env.DEV ? `${location.protocol}//${location.hostname}:7000` : location.origin
}
