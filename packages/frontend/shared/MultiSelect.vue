<template>
  <div class="multi" :class="{ open }">
    <input :id="id" ref="input" v-model="search" type="text" class="inp multi-input"
      :placeholder="modelValue.length ? placeholderMore : placeholder" autocomplete="off"
      role="combobox" aria-autocomplete="list" :aria-expanded="open" :aria-controls="`${id}-list`"
      :aria-activedescendant="open && highlight >= 0 ? `${id}-opt-${highlight}` : undefined"
      :disabled="disabled"
      @focus="open = true" @click="open = true" @blur="onBlur" @input="onInput" @keydown="onKeydown">
    <ul v-show="open" :id="`${id}-list`" class="multi-list" role="listbox" :aria-label="placeholder">
      <li v-if="filtered.length === 0" class="multi-empty">{{ items.length ? 'No match' : emptyText }}</li>
      <li v-for="(item, i) in filtered" :id="`${id}-opt-${i}`" :key="item.value" role="option"
        :class="{ highlighted: highlight === i }" :aria-selected="highlight === i"
        @mousedown.prevent="select(item)">
        {{ item.label }}
      </li>
    </ul>
    <div v-if="modelValue.length" class="multi-tags">
      <span v-for="value in modelValue" :key="value" class="tag">
        {{ tagOf(value) }}
        <button type="button" class="tag-remove" :aria-label="`Remove ${labelOf(value)}`" @mousedown.prevent @click="remove(value)">
          <Icon name="x" />
        </button>
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from './Icon.vue'

/** One option: `label` in the list, `tag` (or the label) on the chosen chip, `value` in the model. */
export interface SelectItem { label: string; value: string; tag?: string }

const props = withDefaults(defineProps<{
  id: string
  items: SelectItem[]
  modelValue: string[]
  placeholder: string
  placeholderMore: string
  emptyText?: string
  disabled?: boolean
}>(), { emptyText: 'Loading', disabled: false })

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

const input = ref<HTMLInputElement | null>(null)
const search = ref('')
const open = ref(false)
const highlight = ref(-1)

const byValue = computed(() => new Map(props.items.map(i => [i.value, i])))
// A value the list does not know (an old token, a list that failed to load) shows as itself
const labelOf = (value: string) => byValue.value.get(value)?.label ?? value
const tagOf = (value: string) => { const i = byValue.value.get(value); return i ? (i.tag ?? i.label) : value }

const filtered = computed(() => {
  const q = search.value.toLowerCase().trim()
  const chosen = new Set(props.modelValue)
  const available = props.items.filter(i => !chosen.has(i.value))
  return q ? available.filter(i => i.label.toLowerCase().includes(q)) : available
})

function select(item: SelectItem) {
  if (!props.modelValue.includes(item.value)) emit('update:modelValue', [...props.modelValue, item.value])
  search.value = ''
  open.value = false
  highlight.value = -1
}

function remove(value: string) {
  emit('update:modelValue', props.modelValue.filter(v => v !== value))
  input.value?.focus()
}

function onInput() {
  open.value = true
  highlight.value = -1
}

function onBlur() { setTimeout(() => { open.value = false }, 150) }

function onKeydown(e: KeyboardEvent) {
  const opts = filtered.value
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    open.value = true
    highlight.value = Math.min(highlight.value + 1, opts.length - 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    highlight.value = Math.max(highlight.value - 1, 0)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    if (highlight.value >= 0 && opts[highlight.value]) select(opts[highlight.value])
  } else if (e.key === 'Escape') {
    if (open.value) e.stopPropagation()
    open.value = false
  } else if (e.key === 'Backspace' && search.value === '' && props.modelValue.length > 0) {
    emit('update:modelValue', props.modelValue.slice(0, -1))
  }
}
</script>

<style scoped>
.multi { position: relative; }
.multi-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.tag { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 3px 0 9px; border-radius: 6px; background: var(--hover); border: 1px solid var(--line); color: var(--strong); font-size: 13px; max-width: 100%; }
.tag-remove { width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 4px; background: none; color: var(--muted); padding: 0; cursor: pointer; flex-shrink: 0; }
.tag-remove svg.i { width: 14px; height: 14px; }
.tag-remove:hover { background: var(--sel); color: var(--strong); }
.multi-list { position: absolute; top: 40px; left: 0; right: 0; z-index: 10; max-height: 260px; overflow: auto; margin: 0; padding: 4px; list-style: none; background: var(--raised); border-radius: 10px; box-shadow: var(--lift-3); }
.multi-list li { padding: 7px 10px; border-radius: 6px; cursor: pointer; }
.multi-list li:hover, .multi-list li.highlighted { background: var(--hover); color: var(--strong); }
.multi-list .multi-empty { color: var(--faint); cursor: default; }
.multi-list .multi-empty:hover { background: none; }
@media (max-width: 760px) {
  .tag { height: 36px; }
  .tag-remove { width: 32px; height: 32px; }
}
</style>
