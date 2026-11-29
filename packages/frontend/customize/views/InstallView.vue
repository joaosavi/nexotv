<template>
  <div class="page">
    <div class="ph"><h1>Install</h1></div>
    <div class="panel ipanel">
      <div class="ilink">
        <div class="f">
          <span class="lbl" id="ilink-label">Install link</span>
          <div class="inp" role="group" aria-labelledby="ilink-label">
            <span v-if="id" class="ell" style="flex:1">{{ manifestUrl }}</span>
            <span v-else class="sk" style="width:60%"></span>
            <span class="gap" v-if="!id"></span>
            <button type="button" class="btn quiet icon mini" :aria-label="copied === 'link' ? 'Link copied' : 'Copy link'" :disabled="!id" @click="copy('link', manifestUrl)">
              <Icon :name="copied === 'link' ? 'check' : 'copy'" />
            </button>
          </div>
        </div>
        <p v-if="dirty" class="note"><span class="dot"></span>Save to send your changes to Stremio.</p>
        <div class="iactions">
          <a :class="['btn', { primary: !dirty }]" :href="stremioUrl" :aria-disabled="!id">Install in Stremio</a>
          <a class="btn" :href="webUrl" target="_blank" rel="noopener" :aria-disabled="!id"><Icon name="ext" />Open Stremio Web</a>
        </div>
      </div>
      <div class="rowp">
        <span class="k" id="shape-label">Channel artwork</span>
        <div class="shape" role="radiogroup" aria-labelledby="shape-label">
          <button v-for="s in SHAPES" :key="s.value" type="button" role="radio" :aria-checked="shape === s.value" :class="{ on: shape === s.value }"
            :disabled="!ready" @click="setShape(s.value)">
            <i :style="s.box"></i>{{ s.label }}
          </button>
        </div>
      </div>
      <div class="rowp">
        <span class="k">Import and export</span>
        <span class="v">
          <button type="button" class="btn" :disabled="!ready || exporting || dirty" :aria-describedby="dirty ? 'export-why' : undefined" @click="exportJson"><Icon name="dl" />{{ exporting ? 'Exporting…' : 'Export JSON' }}</button>
          <button type="button" class="btn" :disabled="!ready" @click="fileInput?.click()"><Icon name="up" />Import JSON</button>
          <input ref="fileInput" type="file" accept="application/json,.json" hidden @change="onFile">
        </span>
      </div>
      <p v-if="dirty" id="export-why" class="note io-err">Save first: Export JSON writes the saved configuration.</p>
      <p v-if="ioError" class="err-line io-err" role="alert"><Icon name="x" />{{ ioError }}</p>
      <div class="rowp">
        <span class="k">Configuration ID</span>
        <span class="v">
          <span class="strong ell">{{ id }}</span>
          <button type="button" class="btn quiet icon" :aria-label="copied === 'id' ? 'ID copied' : 'Copy ID'" :disabled="!id" @click="copy('id', id)">
            <Icon :name="copied === 'id' ? 'check' : 'copy'" />
          </button>
        </span>
      </div>
      <div class="rowp">
        <span class="k">Password</span>
        <span class="v">
          <button type="button" class="btn" :disabled="!ready" @click="pwOpen = true">Change password</button>
          <span v-if="pwDone" class="muted" role="status">Password changed</span>
        </span>
      </div>
    </div>

    <ImportDrawer :open="imp.open" :file-name="imp.fileName" :file="imp.file" @close="imp.open = false" />
    <PasswordDrawer :open="pwOpen" @close="pwOpen = false" @changed="onPwChanged" />
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import Icon from '../../shared/Icon.vue'
import ImportDrawer from '../components/ImportDrawer.vue'
import PasswordDrawer from '../components/PasswordDrawer.vue'
import { api, session, type PosterShape } from '../api'
import { dirty, edit, store } from '../store'
import { copyText } from '../lib'
import { backendOrigin } from '../meta'

const ready = computed(() => store.phase === 'ready')
const id = computed(() => store.saved?.id ?? session.id)
const manifestUrl = computed(() => `${backendOrigin()}/cfg_${id.value}/manifest.json`)
const stremioUrl = computed(() => manifestUrl.value.replace(/^https?:\/\//, 'stremio://'))
const webUrl = computed(() => `https://web.stremio.com/#/addons?addon=${encodeURIComponent(manifestUrl.value)}`)
const shape = computed<PosterShape>(() => store.data.posterShape ?? 'poster')

const SHAPES: Array<{ value: PosterShape; label: string; box: string }> = [
  { value: 'poster', label: 'Portrait', box: 'width:22px;height:32px' },
  { value: 'square', label: 'Square', box: 'width:30px;height:30px' },
  { value: 'landscape', label: 'Landscape', box: 'width:42px;height:24px' },
]

function setShape(v: PosterShape) {
  if (shape.value === v) return
  edit(d => { if (v === 'poster') delete d.posterShape; else d.posterShape = v })
}

const copied = ref<'' | 'link' | 'id'>('')
async function copy(which: 'link' | 'id', text: string) {
  if (await copyText(text)) {
    copied.value = which
    setTimeout(() => { copied.value = '' }, 1600)
  }
}

const exporting = ref(false)
const ioError = ref('')
async function exportJson() {
  ioError.value = ''
  exporting.value = true
  try {
    const blob = await api.exportFile()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const slug = store.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'nexotv'
    a.href = url
    a.download = `${slug}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (err) {
    ioError.value = (err as Error).message
  } finally {
    exporting.value = false
  }
}

const fileInput = ref<HTMLInputElement | null>(null)
const imp = reactive({ open: false, fileName: '', file: null as unknown })

async function onFile(e: Event) {
  ioError.value = ''
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  if (f.size > 1024 * 1024) { ioError.value = 'The file is larger than 1 MB.'; return }
  try {
    imp.file = JSON.parse(await f.text())
  } catch {
    ioError.value = 'The file is not valid JSON.'
    return
  }
  imp.fileName = f.name
  imp.open = true
}

const pwOpen = ref(false)
const pwDone = ref(false)
function onPwChanged() {
  pwOpen.value = false
  pwDone.value = true
  setTimeout(() => { pwDone.value = false }, 4000)
}
</script>

<style scoped>
.ipanel { max-width: 860px; }
.ilink { display: flex; flex-direction: column; gap: 16px; padding: 20px; }
.iactions { display: flex; gap: 10px; flex-wrap: wrap; }
.mini { height: 28px; width: 28px; }
@media (max-width: 760px) { .mini { height: 44px; width: 44px; } }
.note { margin: 0; display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 13px; }
.dot { width: 7px; height: 7px; border-radius: 50%; background: var(--amber); }
.rowp { display: grid; grid-template-columns: 200px 1fr; gap: 16px; align-items: center; padding: 16px 20px; border-top: 1px solid var(--line); }
.rowp .k { color: var(--muted); }
.rowp .v { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-width: 0; }
.io-err { padding: 0 20px 12px 236px; }
.shape { display: flex; gap: 10px; }
.shape button { width: 92px; height: 80px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 8px; padding: 10px; border: 1px solid var(--line); border-radius: 10px; color: var(--muted); font: 13px var(--sans); background: none; cursor: pointer; }
.shape button:hover { color: var(--strong); }
.shape button.on { border-color: #a3a3a3; color: var(--strong); background: var(--hover); }
.shape i { display: block; background: #333; border-radius: 4px; }
@media (max-width: 760px) {
  .rowp { grid-template-columns: 1fr; gap: 10px; }
  .iactions .btn { flex: 1 1 100%; }
  .shape button { width: auto; flex: 1; }
  .io-err { padding: 0 20px 12px; }
}
</style>
