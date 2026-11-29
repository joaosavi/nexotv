<template>
  <div class="f gf">
    <label :for="id">Guide</label>
    <div class="inp guide" :class="{ open }" @mousedown.self.prevent="input?.focus()">
      <span class="res2">
        <input :id="id" ref="input" v-model="draft" type="text" role="combobox" aria-autocomplete="list" autocomplete="off" spellcheck="false"
          placeholder="No guide" maxlength="200" :aria-expanded="open" :aria-controls="`${id}-list`"
          :aria-activedescendant="open && highlight >= 0 ? `${id}-opt-${highlight}` : undefined" :aria-describedby="`${id}-src`"
          @focus="openList" @click="open || openList()" @input="onInput" @blur="onBlur" @keydown="onKeydown">
        <span :id="`${id}-src`" class="src ell" :class="{ bad: missing }">{{ sourceText }}</span>
      </span>
      <button v-if="value || (typed && draft)" type="button" class="clear" aria-label="Clear guide" @mousedown.prevent @click="clear"><Icon name="x" /></button>
      <button type="button" class="chev" tabindex="-1" aria-hidden="true" @mousedown.prevent="toggle"><Icon name="chev" /></button>
    </div>
    <ul v-show="open" :id="`${id}-list`" class="gl" role="listbox" aria-label="Guide ids">
      <li v-if="loading && !options.length" class="gl-empty">Checking the guides</li>
      <li v-else-if="!options.length" class="gl-empty">{{ guides.length || ownGuide ? 'No match. Enter keeps the id you typed.' : 'Add a guide in Lists to get suggestions.' }}</li>
      <li v-for="(o, i) in options" :id="`${id}-opt-${i}`" :key="`${o.source}|${o.id}`" role="option"
        :class="{ highlighted: highlight === i }" :aria-selected="highlight === i" @mousedown.prevent="choose(o.id)">
        <span class="strong ell">{{ o.id }}</span>
        <span class="muted ell">{{ o.source }}<template v-if="o.channel"> ({{ o.channel }})</template></span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Icon from '../../shared/Icon.vue'
import { checkGuide, store } from '../store'
import { normalizeName } from '../lib'

/**
 * The rule's `guide`: the channel id in the provider guide or in one of the
 * configuration guides. Suggestions are the matches of each guide check, then every other id of each guide.
 */
const props = defineProps<{
  id: string
  /** The rule's guide, when set. */
  value: string
  /** The guide id the preview resolved for the channel (provider or extra guide). */
  ownGuide: string
  channelNames: string[]
}>()
const emit = defineEmits<{ commit: [value: string] }>()

const LIST_GUIDE = 'List guide'
const input = ref<HTMLInputElement | null>(null)
const draft = ref('')
const open = ref(false)
const highlight = ref(-1)
const typed = ref(false)

const shown = computed(() => props.value || props.ownGuide)
watch(shown, v => { if (!open.value) draft.value = v }, { immediate: true })

const guides = computed(() => store.data.guides)

// One check per guide URL; the store keeps the answer for the page
watch(() => guides.value.map(g => g.url).join('\n'), () => { for (const g of guides.value) checkGuide(g.url) }, { immediate: true })

const loading = computed(() => guides.value.some(g => store.guideChecks[g.url]?.state === 'loading'))

interface Option { id: string; source: string; channel?: string; mine: boolean }

const all = computed<Option[]>(() => {
  const mine = new Set(props.channelNames.map(normalizeName))
  const out: Option[] = []
  const seen = new Set<string>()
  for (const g of guides.value) {
    for (const m of store.guideChecks[g.url]?.result?.matches ?? []) {
      const key = `${g.id}|${m.guideId}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ id: m.guideId, source: g.name, channel: m.channel, mine: mine.has(normalizeName(m.channel)) })
    }
  }
  // Then every other channel id of each guide, so a channel the guide did not match can still pick one
  for (const g of guides.value) {
    for (const id of store.guideChecks[g.url]?.result?.ids ?? []) {
      const key = `${g.id}|${id}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ id, source: g.name, mine: false })
    }
  }
  if (!props.value && props.ownGuide && !out.some(o => o.id === props.ownGuide)) out.unshift({ id: props.ownGuide, source: LIST_GUIDE, mine: true })
  // The matches of this channel first, then the rest in guide order
  return out.sort((a, b) => Number(b.mine) - Number(a.mine))
})

const options = computed(() => {
  const q = typed.value ? draft.value.toLowerCase().trim() : ''
  const hits = q ? all.value.filter(o => o.id.toLowerCase().includes(q) || (o.channel ?? '').toLowerCase().includes(q)) : all.value
  return hits.slice(0, 50)
})

/** Which guide the shown id comes from: a configuration guide's name, or the list's own guide. */
const sourceOf = (id: string) => {
  if (!id) return ''
  for (const g of guides.value) {
    const r = store.guideChecks[g.url]?.result
    if (r?.matches.some(m => m.guideId === id) || r?.ids?.includes(id)) return g.name
  }
  return LIST_GUIDE
}

// A rule id that the fresh preview could not resolve is in no guide
const missing = computed(() => !!props.value && store.previewState === 'done' && props.ownGuide !== props.value && !open.value)
const sourceText = computed(() => {
  if (open.value && typed.value) return draft.value.trim() ? 'Enter keeps the id you typed' : 'Enter removes the guide'
  if (missing.value) return 'No guide has this id'
  return sourceOf(shown.value) || 'Pick an id from a guide'
})

function openList() {
  open.value = true
  typed.value = false
  highlight.value = -1
}

function toggle() {
  if (open.value) { open.value = false; return }
  input.value?.focus()
  openList()
}

function onInput() {
  open.value = true
  typed.value = true
  highlight.value = -1
}

function commit(v: string) {
  const next = v.trim()
  draft.value = next || props.ownGuide
  open.value = false
  typed.value = false
  if (next === props.value) return
  // Typing the id the channel already has adds nothing
  if (!props.value && next === props.ownGuide) return
  emit('commit', next)
}

function choose(id: string) { commit(id) }

function clear() {
  draft.value = ''
  commit('')
  input.value?.focus()
}

function onBlur() {
  setTimeout(() => {
    if (document.activeElement === input.value) return
    if (open.value || draft.value.trim() !== shown.value) commit(draft.value)
  }, 150)
}

function onKeydown(e: KeyboardEvent) {
  const opts = options.value
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    open.value = true
    highlight.value = Math.min(highlight.value + 1, opts.length - 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    highlight.value = Math.max(highlight.value - 1, 0)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    commit(highlight.value >= 0 && opts[highlight.value] ? opts[highlight.value].id : draft.value)
  } else if (e.key === 'Escape' && open.value) {
    e.stopPropagation()
    open.value = false
    typed.value = false
    draft.value = shown.value
  }
}
</script>

<style scoped>
.gf { position: relative; }
.guide { height: auto; min-height: 44px; padding: 4px 4px 4px 11px; gap: 2px; cursor: text; }
.res2 { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.3; }
.res2 input { height: 20px; flex: none; }
.src { font-size: 13px; color: var(--muted); }
.src.bad { color: var(--red); }
.clear, .chev { width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 6px; background: none; color: var(--faint); padding: 0; cursor: pointer; flex-shrink: 0; }
.clear:hover, .chev:hover { background: var(--hover); color: var(--strong); }
.chev svg.i { transition: transform .15s; }
.open .chev svg.i { transform: rotate(180deg); }
.gl { position: absolute; top: 100%; left: 0; right: 0; z-index: 10; margin: 4px 0 0; max-height: 280px; overflow: auto; padding: 4px; list-style: none; background: var(--raised); border-radius: 10px; box-shadow: var(--lift-3); }
.gl li { display: flex; flex-direction: column; padding: 6px 10px; border-radius: 6px; cursor: pointer; line-height: 1.35; min-width: 0; }
.gl li .muted { font-size: 13px; }
.gl li:hover, .gl li.highlighted { background: var(--hover); }
.gl .gl-empty { color: var(--faint); cursor: default; }
.gl .gl-empty:hover { background: none; }
@media (max-width: 760px) {
  .clear, .chev { width: 44px; height: 44px; }
}
</style>
