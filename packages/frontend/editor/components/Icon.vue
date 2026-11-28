<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path v-if="name === 'up'" d="m6 15 6-6 6 6" />
    <path v-else-if="name === 'down'" d="m6 9 6 6 6-6" />
    <path v-else-if="name === 'remove'" d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
    <path v-else-if="name === 'upload'" d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" />
    <path v-else-if="name === 'plus'" d="M12 5v14M5 12h14" />
    <path v-else-if="name === 'merge'" d="M6 4v6a6 6 0 0 0 6 6h6M14 12l4 4-4 4M6 20v-4" />
  </svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ name: 'up' | 'down' | 'remove' | 'upload' | 'plus' | 'merge'; size?: number }>(), { size: 16 })
</script>
