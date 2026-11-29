<template>
  <svg :width="size" :height="size" viewBox="0 0 48 48" aria-hidden="true" focusable="false" style="flex-shrink:0">
    <rect x="1" y="1" width="46" height="46" rx="12" fill="#171717" stroke="#2a2a2a" />
    <path d="M15 34V14l18 20V14" fill="none" stroke="#3ecf8e" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 24 })
</script>
