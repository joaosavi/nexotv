<template>
  <header class="bar lite-bar">
    <a class="brandmark" href="/configure"><LogoMark />{{ info?.name || 'NexoTV' }}</a>
    <span class="crumb hide-m">/ <b>{{ reconfigure ? 'Edit install' : 'Lite' }}</b></span>
    <span class="gap"></span>
    <nav class="lite-links" aria-label="Project">
      <a v-if="customize" class="btn quiet" href="/customize">Customize</a>
      <a class="btn quiet hide-m" href="https://github.com/joaosavi/nexotv#readme" target="_blank" rel="noopener">Docs</a>
    </nav>
  </header>
</template>

<script setup lang="ts">
import LogoMark from '../../shared/LogoMark.vue'
import { useAddonInfo } from '../composables/useAddonInfo'
import { useCustomizeAvailable } from '../composables/useCustomizeAvailable'

defineProps<{ reconfigure: boolean }>()
const { info } = useAddonInfo()
const { available: customize } = useCustomizeAvailable()
</script>
