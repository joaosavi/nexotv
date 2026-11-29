<template>
  <Drawer :open="open" :title="`Import ${fileName}`" @close="emit('close')">
    <div v-if="error" class="empty">
      <h2>Cannot read this file</h2>
      <p class="muted" style="margin:0;text-align:center">{{ error }}</p>
      <button type="button" class="btn primary" @click="run">Try again</button>
    </div>
    <template v-else>
      <div class="check">
        <div class="kv"><span>Catalogs</span><V :v="cur?.catalogs" /></div>
        <div class="kv"><span>Channels</span><V :v="cur?.channels" /></div>
        <div class="kv"><span>Logo URLs</span><V :v="cur?.logoUrls" /></div>
        <div class="kv"><span>Guides</span><V :v="cur?.guides" /></div>
      </div>
      <div class="seg" role="radiogroup" aria-label="Import mode">
        <button type="button" role="radio" :aria-checked="mode === 'replace'" :class="{ on: mode === 'replace' }" @click="mode = 'replace'">Replace current</button>
        <button type="button" role="radio" :aria-checked="mode === 'add'" :class="{ on: mode === 'add' }" @click="mode = 'add'">Add to current</button>
      </div>
      <div v-if="mode === 'replace'" class="check">
        <div class="kv"><span>Catalogs removed</span><V :v="cur?.removed.catalogs" /></div>
        <div class="kv"><span>Channel edits removed</span><V :v="cur?.removed.channelEdits" /></div>
        <div class="kv"><span>Guides removed</span><V :v="cur?.removed.guides" /></div>
        <div class="kv"><span>Lists kept</span><V :v="cur?.lists" /></div>
        <div class="kv"><span>Skipped</span><span :style="cur?.skipped.length ? 'color:var(--amber)' : ''"><V :v="cur?.skipped.length" /></span></div>
      </div>
      <div v-else class="check">
        <div class="kv"><span>Catalogs added</span><V :v="cur?.added.catalogs" /></div>
        <div class="kv"><span>Catalogs merged by name</span><V :v="cur?.added.merged" /></div>
        <div class="kv"><span>Channels added</span><V :v="cur?.added.channels" /></div>
        <div class="kv"><span>Guides added</span><V :v="cur?.added.guides" /></div>
        <div class="kv"><span>Skipped</span><span :style="cur?.skipped.length ? 'color:var(--amber)' : ''"><V :v="cur?.skipped.length" /></span></div>
        <div class="kv"><span>Channel edits kept</span><V :v="cur ? keptEdits : undefined" /></div>
        <div class="kv"><span>Lists kept</span><V :v="cur?.lists" /></div>
      </div>
      <div v-if="cur?.warnings.length" class="sec">
        <h3>To check</h3>
        <div class="check skip">
          <div class="skip-row skip-head"><span>Item</span><span>What changed</span></div>
          <div v-for="(w, i) in cur.warnings" :key="i" class="skip-row"><span class="strong">{{ w.name }}</span><span class="muted">{{ w.reason }}</span></div>
        </div>
      </div>
      <div v-if="cur?.skipped.length" class="sec">
        <h3>Skipped</h3>
        <div class="check skip">
          <div class="skip-row skip-head"><span>Item</span><span>Reason</span></div>
          <div v-for="(s, i) in cur.skipped" :key="i" class="skip-row"><span class="strong">{{ s.name }}</span><span class="muted">{{ s.reason }}</span></div>
        </div>
      </div>
    </template>
    <template #footer>
      <button type="button" class="btn quiet" @click="emit('close')">Cancel</button>
      <span class="gap"></span>
      <button type="button" class="btn primary" :disabled="!cur" @click="apply">{{ mode === 'replace' ? 'Replace current' : 'Add to current' }}</button>
    </template>
  </Drawer>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, ref, shallowRef, watch } from 'vue'
import Drawer from './Drawer.vue'
import { api, type ImportPreview } from '../api'
import { replaceData, store } from '../store'
import { fmt } from '../lib'

const props = defineProps<{ open: boolean; fileName: string; file: unknown }>()
const emit = defineEmits<{ close: [] }>()

/** A number, or a skeleton while it loads. */
const V = defineComponent({
  props: { v: { type: Number, required: false } },
  setup: p => () => (typeof p.v === 'number' ? h('span', fmt(p.v)) : h('span', { class: 'sk', style: 'width:28px' })),
})

const mode = ref<'replace' | 'add'>('replace')
const results = shallowRef<{ replace?: ImportPreview; add?: ImportPreview }>({})
const error = ref('')
const cur = computed(() => results.value[mode.value])
const keptEdits = computed(() => store.data.profile.channels.length)

watch(() => props.open, open => {
  if (!open) return
  mode.value = 'replace'
  run()
})

async function run() {
  error.value = ''
  results.value = {}
  try {
    const [replace, add] = await Promise.all([api.importPreview(props.file, 'replace'), api.importPreview(props.file, 'add')])
    results.value = { replace, add }
  } catch (err) {
    error.value = (err as Error).message
  }
}

function apply() {
  if (!cur.value) return
  replaceData(cur.value.data)
  emit('close')
}
</script>

<style scoped>
.summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 16px; }
.summary .kv + .kv { border-top: 0; }
@media (max-width: 760px) { .summary { grid-template-columns: 1fr; } .summary .kv + .kv { border-top: 1px solid var(--line); } }

.skip { padding: 0 16px; }
.skip-row { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 12px; padding: 9px 0; overflow-wrap: anywhere; }
.skip-row + .skip-row { border-top: 1px solid var(--line); }
.skip-head { font-size: 13px; color: var(--faint); padding: 8px 0 6px; }
@media (max-width: 760px) { .skip-row { grid-template-columns: 1fr; gap: 2px; } .skip-head { display: none; } .skip-head + .skip-row { border-top: 0; } }

.sec { display: flex; flex-direction: column; gap: 10px; }
.empty { display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 56px 20px; }
</style>
