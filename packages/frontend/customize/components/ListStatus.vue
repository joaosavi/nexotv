<template>
  <span class="st" :class="cls" :title="text"><i></i><span class="ell">{{ text }}</span></span>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  entry?: { state: string; result?: { status: 'ok' | 'error'; message?: string }; error?: string }
  okText?: string
}>()

const cls = computed(() => {
  const e = props.entry
  if (!e || e.state === 'loading') return 'run'
  if (e.state === 'error' || e.result?.status === 'error') return 'err'
  return 'ok'
})

const text = computed(() => {
  const e = props.entry
  if (!e) return 'Not checked'
  if (e.state === 'loading') return 'Checking'
  if (e.state === 'error') return e.error || 'Check failed'
  if (e.result?.status === 'error') return e.result.message || 'Not working'
  return props.okText ?? 'Working'
})
</script>

<style scoped>
.st { max-width: 100%; }
</style>
