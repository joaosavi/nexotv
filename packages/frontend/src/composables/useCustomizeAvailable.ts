import { ref } from 'vue'

const available = ref(false)
let asked = false

/** True when this server has Customize turned on: GET /customize/api/info answers 200. */
export function useCustomizeAvailable() {
  if (!asked) {
    asked = true
    fetch('/customize/api/info', { cache: 'no-store' })
      .then(r => { available.value = r.ok })
      .catch(() => { available.value = false })
  }
  return { available }
}
