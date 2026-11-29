<template>
  <span class="st" :class="cls" :title="text"><i></i><span class="ell">{{ text }}</span></span>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  entry?: { state: string; result?: { status: 'ok' | 'error'; message?: string }; error?: string }
  okText?: string
  /** A guide that answered with no channels. */
  empty?: boolean
}>()

const cls = computed(() => {
  const e = props.entry
  if (!e) return 'idle'
  if (e.state === 'loading') return 'run'
  if (e.state === 'error' || e.result?.status === 'error') return 'err'
  return props.empty ? 'run' : 'ok'
})

const text = computed(() => {
  const e = props.entry
  if (!e) return 'Not checked'
  if (e.state === 'loading') return 'Checking'
  if (e.state === 'error') return e.error || 'Check failed'
  if (e.result?.status === 'error') return e.result.message || 'Not working'
  if (props.empty) return 'No channels'
  return props.okText ?? 'Working'
})
</script>

<style scoped>
.st { max-width: 100%; }
</style>
