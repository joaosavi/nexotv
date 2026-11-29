import { ref } from 'vue'

const available = ref(false)
let asked = false

/** True when this server has Customize turned on. GET /api/customize answers on every instance. */
export function useCustomizeAvailable() {
  if (!asked) {
    asked = true
    fetch('/api/customize', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : { enabled: false }))
      .then((b: { enabled?: unknown }) => { available.value = b.enabled === true })
      .catch(() => { available.value = false })
  }
  return { available }
}
