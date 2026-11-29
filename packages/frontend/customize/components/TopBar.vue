<template>
  <header class="bar topbar">
    <a class="brandmark" href="/customize/"><LogoMark />NexoTV</a>
    <span v-if="crumb" class="crumb hide-m">/ <b>{{ crumb }}</b></span>
    <span class="gap"></span>
    <a class="btn quiet hide-m" :href="DOCS_URL" target="_blank" rel="noopener">Docs</a>
  </header>
</template>

<script setup lang="ts">
import LogoMark from '../../shared/LogoMark.vue'
import { DOCS_URL } from '../meta'

defineProps<{ crumb?: string }>()
</script>

<style scoped>
.topbar { padding: 0 24px; }
@media (max-width: 760px) { .topbar { padding: 0 16px; } }
</style>
