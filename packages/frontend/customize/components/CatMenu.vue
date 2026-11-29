<template>
  <MenuButton>
    <template #trigger="{ open, toggle, id }">
      <button type="button" :class="boxed ? 'btn icon' : 'm'" :aria-label="`Catalog actions for ${name}`" aria-haspopup="menu"
        :aria-expanded="open" :aria-controls="id" @click="toggle"><Icon name="more" /></button>
    </template>
    <button type="button" role="menuitem" @click="emit('rename')">Rename</button>
    <template v-if="boxed">
      <button type="button" role="menuitem" @click="emit('up')">Move up</button>
      <button type="button" role="menuitem" @click="emit('down')">Move down</button>
    </template>
    <button type="button" role="menuitem" class="danger" @click="emit('delete')">Delete</button>
  </MenuButton>
</template>

<script setup lang="ts">
import Icon from '../../shared/Icon.vue'
import MenuButton from './MenuButton.vue'

defineProps<{ name: string; boxed?: boolean }>()
const emit = defineEmits<{ rename: []; delete: []; up: []; down: [] }>()
</script>

<style scoped>
.m { width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; color: var(--muted); background: none; border: 0; border-radius: 6px; padding: 0; cursor: pointer; }
.m:hover { color: var(--strong); background: var(--sel); }
</style>
