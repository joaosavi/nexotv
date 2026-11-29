<template>
  <div class="f">
    <span class="lbl" :id="`${id}-label`">Channel artwork</span>
    <div class="seg" role="radiogroup" :aria-labelledby="`${id}-label`">
      <button v-for="s in SHAPES" :key="s.value" type="button" role="radio"
        :class="{ on: modelValue === s.value }" :aria-checked="modelValue === s.value"
        @click="emit('update:modelValue', s.value)">{{ s.label }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { PosterShape } from '../types/config'

defineProps<{ id: string; modelValue: PosterShape }>()
const emit = defineEmits<{ 'update:modelValue': [value: PosterShape] }>()

const SHAPES: { value: PosterShape; label: string }[] = [
  { value: 'poster', label: 'Portrait' },
  { value: 'square', label: 'Square' },
  { value: 'landscape', label: 'Landscape 16:9' },
]
</script>
