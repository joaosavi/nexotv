<template>
  <span v-if="entry?.state === 'loading'" class="sk" style="width:36px" aria-label="Loading"></span>
  <span v-else-if="!entry" class="faint">Not checked</span>
  <span v-else>{{ value }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { fmt } from '../lib'

const props = defineProps<{ entry?: { state: string; result?: any; error?: string }; field: string }>()
const value = computed(() => {
  const v = props.entry?.result?.[props.field]
  return typeof v === 'number' ? fmt(v) : ''
})
</script>
