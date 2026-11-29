<template>
  <label class="cbx" :class="{ disabled }">
    <input type="checkbox" :id="id" :checked="modelValue" :disabled="disabled"
      @change="emit('update:modelValue', ($event.target as HTMLInputElement).checked)">
    <span><slot /></span>
  </label>
</template>

<script setup lang="ts">
defineProps<{ modelValue: boolean; id: string; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>
