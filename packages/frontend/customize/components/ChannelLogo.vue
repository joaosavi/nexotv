<template>
  <img v-if="src && !broken" :src="src" alt="" loading="lazy" referrerpolicy="no-referrer" @error="broken = true">
  <Icon v-else :name="fallback" />
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import Icon, { type IconName } from '../../shared/Icon.vue'

const props = withDefaults(defineProps<{ src?: string; fallback?: IconName }>(), { fallback: 'layers' })
const broken = ref(false)
// A new URL gets a new try
watch(() => props.src, () => { broken.value = false })
</script>
