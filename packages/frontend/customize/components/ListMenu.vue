<template>
  <MenuButton>
    <template #trigger="{ open, toggle, id }">
      <button type="button" class="btn quiet icon" :aria-label="kind === 'list' ? `List actions for ${name}` : `Guide actions for ${name}`"
        aria-haspopup="menu" :aria-expanded="open" :aria-controls="id" @click="toggle"><Icon name="more" /></button>
    </template>
    <button type="button" role="menuitem" @click="emit('edit')">{{ kind === 'from-list' ? 'Edit list' : 'Edit' }}</button>
    <button type="button" role="menuitem" @click="emit('recheck')">Check again</button>
    <button v-if="kind !== 'from-list'" type="button" role="menuitem" class="danger" @click="emit('remove')">Remove</button>
  </MenuButton>
</template>

<script setup lang="ts">
import Icon from '../../shared/Icon.vue'
import MenuButton from './MenuButton.vue'

withDefaults(defineProps<{ name: string; kind?: 'list' | 'guide' | 'from-list' }>(), { kind: 'list' })
const emit = defineEmits<{ edit: []; recheck: []; remove: [] }>()
</script>
