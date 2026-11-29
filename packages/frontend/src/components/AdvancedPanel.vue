<template>
  <div class="advanced">
    <button type="button" class="toggle" :aria-expanded="open" :aria-controls="id" @click="emit('update:open', !open)">
      <Icon name="right" />{{ label }}
    </button>
    <div v-show="open" :id="id" class="advanced-body">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import Icon from '../../shared/Icon.vue'

withDefaults(defineProps<{ open: boolean; id: string; label?: string }>(), { label: 'More options' })
const emit = defineEmits<{ 'update:open': [value: boolean] }>()
</script>
