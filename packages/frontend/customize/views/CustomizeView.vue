<template>
  <div class="row" :class="{ split: !!panel }">
    <div class="page">
      <div class="ph"><h1>Customize</h1></div>
      <div class="cz">
        <!-- Catalogs column (desktop) -->
        <div class="cats" data-sort aria-label="Catalogs">
          <div class="cat head">Catalogs</div>
          <template v-if="ready">
            <div v-for="(c, i) in categories" :key="c.name" data-sort-item class="cat" :class="[{ on: isCat(c.name) }, catSort.rowClass(i)]">
              <button type="button" class="grip-btn" data-grip :aria-label="`Move ${c.name}. Use the up and down arrows.`"
                @pointerdown="catSort.onPointerDown($event, i)" @keydown="catSort.onKeydown($event, i, categories.length)">
                <Icon name="grip" class="grip" />
              </button>
              <form v-if="renaming === c.name" class="cat-edit" @submit.prevent="commitRename">
                <input v-model="nameDraft" class="inp sm" :aria-label="`New name for ${c.name}`" @keydown.esc="renaming = ''" @blur="commitRename">
              </form>
              <button v-else type="button" class="cat-name ell" :aria-current="isCat(c.name) ? 'true' : undefined" @click="pick({ kind: 'cat', name: c.name })">{{ c.name }}</button>
              <span class="c">{{ countOf(c.name) }}</span>
              <CatMenu v-if="isCat(c.name)" :name="c.name" @rename="startRename(c.name)" @delete="removeCategory(c.name)" />
              <span v-else class="sp"></span>
            </div>
            <form v-if="creating" class="newcat" @submit.prevent="commitNew">
              <input v-model="nameDraft" class="inp sm" aria-label="Catalog name" placeholder="Catalog name" @keydown.esc="creating = false" @blur="commitNew">
            </form>
          </template>
          <template v-else>
            <div v-for="n in 4" :key="n" class="cat"><span class="sk" style="width:110px;margin-left:24px"></span></div>
          </template>
          <p v-if="nameError" class="err-line cat-err"><Icon name="x" />{{ nameError }}</p>
          <button type="button" class="cat other" :class="{ on: current.kind === 'other' }" @click="pick({ kind: 'other' })">
            <span class="ell">Other channels</span><span class="c">{{ ready && preview ? fmt(preview.other.count) : '' }}</span><span class="sp"></span>
          </button>
          <button type="button" class="cat" :class="{ on: current.kind === 'hidden' }" @click="pick({ kind: 'hidden' })">
            <span class="ell">Hidden</span><span class="c">{{ ready && preview ? fmt(preview.hidden.length) : '' }}</span><span class="sp"></span>
          </button>
          <button type="button" class="btn quiet newbtn" :disabled="!ready" @click="startNew"><Icon name="plus" />New catalog</button>
        </div>

        <div class="czmain">
          <!-- Catalog picker (phone) -->
          <div class="only-m mrow">
            <form v-if="creating || renaming" class="mrow-form" @submit.prevent="creating ? commitNew() : commitRename()">
              <input v-model="nameDraft" class="inp" :aria-label="creating ? 'Catalog name' : 'New catalog name'" placeholder="Catalog name"
                @keydown.esc="creating = false; renaming = ''">
              <button type="submit" class="btn primary">{{ creating ? 'Create' : 'Rename' }}</button>
            </form>
            <template v-else>
              <label class="inp picker">
                <span class="ell">{{ currentLabel }}</span><span class="gap"></span><span class="faint">{{ currentCount }}</span><Icon name="chev" class="faint" />
                <select :value="pickerValue" aria-label="Catalog" @change="onPicker(($event.target as HTMLSelectElement).value)">
                  <option v-for="c in categories" :key="c.name" :value="`cat:${c.name}`">{{ c.name }}</option>
                  <option value="other">Other channels</option>
                  <option value="hidden">Hidden</option>
                </select>
              </label>
              <button type="button" class="btn" :disabled="!ready" @click="startNew"><Icon name="plus" />New</button>
              <CatMenu v-if="current.kind === 'cat'" :name="current.name" boxed @rename="startRename(current.name)" @delete="removeCategory(current.name)"
                @up="moveCurrent(-1)" @down="moveCurrent(1)" />
            </template>
          </div>
          <p v-if="nameError" class="only-m err-line"><Icon name="x" />{{ nameError }}</p>

          <!-- Other channels -->
          <div v-if="current.kind === 'other'" class="panel">
            <div class="rowp first">
              <span class="k">Channels</span>
              <span class="v strong">{{ preview ? fmt(preview.other.count) : '' }}</span>
            </div>
            <div class="rowp">
              <span class="k" id="other-label">In Stremio</span>
              <div class="seg w" role="radiogroup" aria-labelledby="other-label">
                <button type="button" role="radio" :aria-checked="profile.otherGroups === 'keep'" :class="{ on: profile.otherGroups === 'keep' }" @click="setOther('keep')">Shown</button>
                <button type="button" role="radio" :aria-checked="profile.otherGroups === 'hide'" :class="{ on: profile.otherGroups === 'hide' }" @click="setOther('hide')">Hidden</button>
              </div>
            </div>
          </div>

          <template v-else>
            <div class="tool">
              <label class="inp search"><Icon name="search" class="faint" /><input v-model="query" type="search" placeholder="Search" aria-label="Search channels"></label>
              <span class="gap"></span>
              <button v-if="current.kind === 'cat'" type="button" class="btn" :disabled="!ready" @click="openAdd(null)"><Icon name="plus" />Add channels</button>
            </div>

            <div v-if="store.previewState === 'error' && !preview" class="panel">
              <div class="empty">
                <span class="tile"><Icon name="x" /></span>
                <h2>Cannot build the preview</h2>
                <p class="muted" style="margin:0;text-align:center">{{ store.previewError }}</p>
                <button type="button" class="btn primary" @click="schedulePreview(0)">Try again</button>
              </div>
            </div>

            <div v-else class="panel">
              <!-- Hidden channels -->
              <table v-if="current.kind === 'hidden'" class="czt">
                <thead><tr><th>Channel</th><th class="hide-m">List</th><th style="width:44px"><span class="sr-only">Open</span></th></tr></thead>
                <tbody v-if="!preview">
                  <tr v-for="n in 4" :key="n"><td><span class="who"><span class="tile"></span><span class="sk" style="width:120px"></span></span></td><td class="hide-m"><span class="sk" style="width:80px"></span></td><td></td></tr>
                </tbody>
                <tbody v-else>
                  <tr v-for="h in hiddenRows" :key="h.id + h.name" :class="{ sel: panel?.hidden && norm(panel.name) === norm(h.name) }">
                    <td class="chcell">
                      <button type="button" class="rowbtn who" @click="openHidden(h)">
                        <span class="tile"><Icon name="eye" /></span><span class="nm ell">{{ h.name }}</span>
                      </button>
                    </td>
                    <td class="muted hide-m">{{ listName(h.list) }}</td>
                    <td><Icon name="right" class="faint" /></td>
                  </tr>
                  <tr v-if="!hiddenRows.length"><td colspan="3" class="emptycell">{{ query ? 'No channel matches the search' : 'No hidden channels' }}</td></tr>
                </tbody>
              </table>

              <!-- Channels of a catalog -->
              <table v-else class="czt" data-sort>
                <thead>
                  <tr>
                    <th style="width:40px"><span class="sr-only">Order</span></th><th>Channel</th><th class="r">Streams</th>
                    <th class="r hide-m hide-split">Lists</th><th style="width:44px"><span class="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody v-if="!preview">
                  <tr v-for="n in 6" :key="n">
                    <td><Icon name="grip" class="grip" /></td>
                    <td><span class="who"><span class="tile"></span><span class="sk" style="width:120px"></span></span></td>
                    <td class="r"><span class="sk" style="width:16px"></span></td><td class="r hide-m hide-split"><span class="sk" style="width:16px"></span></td><td></td>
                  </tr>
                </tbody>
                <tbody v-else>
                  <tr v-for="(ch, i) in channelRows" :key="ch.id || ch.name" data-sort-item
                    :class="[{ sel: panel && !panel.hidden && norm(panel.name) === norm(ch.name) }, chSort.rowClass(i)]">
                    <td>
                      <button type="button" class="grip-btn" data-grip :disabled="!!query" :aria-label="`Move ${ch.name}. Use the up and down arrows.`"
                        @pointerdown="chSort.onPointerDown($event, i)" @keydown="chSort.onKeydown($event, i, channelRows.length)">
                        <Icon name="grip" class="grip" />
                      </button>
                    </td>
                    <td class="chcell">
                      <button type="button" class="rowbtn who" @click="openChannel(ch)">
                        <span class="tile"><ChannelLogo :src="ch.logo" /></span>
                        <span class="nm ell">{{ ch.name }}</span>
                      </button>
                    </td>
                    <td class="r">{{ fmt(ch.streams.length) }}</td>
                    <td class="r hide-m hide-split">{{ fmt(listCount(ch)) }}</td>
                    <td><Icon name="right" class="faint" /></td>
                  </tr>
                  <tr v-if="!channelRows.length">
                    <td colspan="5" class="emptycell">
                      <template v-if="query">No channel matches the search</template>
                      <span v-else class="empty-inline">No channels in this catalog<button type="button" class="btn primary" @click="openAdd(null)"><Icon name="plus" />Add channels</button></span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </div>
      </div>
    </div>

    <ChannelPanel v-if="panel" :key="panel.hidden ? 'h' : 'c'" :channel="panelChannel" :hidden="panel.hidden" :hidden-list="panel.list"
      @close="panel = null" @renamed="n => { if (panel) panel.name = n }" @add-stream="ch => openAdd(ch)" />

    <AddChannelsDrawer :open="add.open" :catalog="add.catalog" :target="add.target" @close="add.open = false" />
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import Icon from '../../shared/Icon.vue'
import CatMenu from '../components/CatMenu.vue'
import ChannelPanel from '../components/ChannelPanel.vue'
import AddChannelsDrawer from '../components/AddChannelsDrawer.vue'
import ChannelLogo from '../components/ChannelLogo.vue'
import type { PreviewChannel } from '../api'
import { edit, listName, schedulePreview, store } from '../store'
import { fmt, normalizeName } from '../lib'
import { categoryExists, deleteCategory, ensureRule, move, renameCategory, ruleFor } from '../profile'
import { useSortable } from '../sortable'

type Current = { kind: 'cat'; name: string } | { kind: 'other' } | { kind: 'hidden' }

const norm = normalizeName
const ready = computed(() => store.phase === 'ready')
const profile = computed(() => store.data.profile)
const categories = computed(() => profile.value.categories)
const preview = computed(() => store.preview)

const current = ref<Current>({ kind: 'other' })
const query = ref('')
let touched = false

// Open the first catalog once the data arrives, and follow renames and deletes
watch(categories, cats => {
  const c = current.value
  if (c.kind === 'cat' && cats.some(x => x.name === c.name)) return
  if (c.kind === 'cat' || (c.kind === 'other' && !touched)) current.value = cats[0] ? { kind: 'cat', name: cats[0].name } : { kind: 'other' }
}, { immediate: true, deep: true })

function pick(c: Current) {
  touched = true
  current.value = c
  query.value = ''
}

const isCat = (name: string) => current.value.kind === 'cat' && current.value.name === name

function catalogOf(name: string) {
  return preview.value?.catalogs.find(c => c.name === name)
}

function countOf(name: string) {
  const c = catalogOf(name)
  return c ? fmt(c.channels.length) : preview.value ? '0' : ''
}

const pickerValue = computed(() => (current.value.kind === 'cat' ? `cat:${current.value.name}` : current.value.kind))
const currentLabel = computed(() => (current.value.kind === 'cat' ? current.value.name : current.value.kind === 'other' ? 'Other channels' : 'Hidden'))
const currentCount = computed(() => {
  if (!preview.value) return ''
  if (current.value.kind === 'cat') return countOf(current.value.name)
  if (current.value.kind === 'other') return fmt(preview.value.other.count)
  return fmt(preview.value.hidden.length)
})

function onPicker(v: string) {
  if (v === 'other' || v === 'hidden') pick({ kind: v })
  else pick({ kind: 'cat', name: v.slice(4) })
}

const channelRows = computed<PreviewChannel[]>(() => {
  if (current.value.kind !== 'cat') return []
  const list = catalogOf(current.value.name)?.channels ?? []
  const q = norm(query.value)
  return q ? list.filter(c => norm(c.name).includes(q)) : list
})

const hiddenRows = computed(() => {
  const list = preview.value?.hidden ?? []
  const q = norm(query.value)
  return q ? list.filter(h => norm(h.name).includes(q)) : list
})

const listCount = (ch: PreviewChannel) => new Set(ch.streams.map(s => s.list)).size

// ---------- Catalog edits ----------

const creating = ref(false)
const renaming = ref('')
const nameDraft = ref('')
const nameError = ref('')

function startNew() {
  renaming.value = ''
  nameDraft.value = ''
  nameError.value = ''
  creating.value = true
  requestAnimationFrame(() => visibleInput('.newcat input, .mrow-form input')?.focus())
}

function visibleInput(sel: string) {
  return Array.from(document.querySelectorAll<HTMLInputElement>(sel)).find(el => el.offsetParent !== null)
}

function commitNew() {
  if (!creating.value) return
  const name = nameDraft.value.trim()
  if (!name) { creating.value = false; nameError.value = ''; return }
  if (categoryExists(profile.value, name)) { nameError.value = `A catalog named ${name} exists.`; return }
  edit(d => { d.profile.categories.push({ name, groups: [] }) })
  creating.value = false
  nameError.value = ''
  pick({ kind: 'cat', name })
}

function startRename(name: string) {
  creating.value = false
  nameDraft.value = name
  nameError.value = ''
  renaming.value = name
  requestAnimationFrame(() => visibleInput('.cat-edit input, .mrow-form input')?.select())
}

function commitRename() {
  const from = renaming.value
  if (!from) return
  const to = nameDraft.value.trim()
  if (!to || to === from) { renaming.value = ''; nameError.value = ''; return }
  if (categoryExists(profile.value, to, from)) { nameError.value = `A catalog named ${to} exists.`; return }
  edit(d => renameCategory(d.profile, from, to))
  renaming.value = ''
  nameError.value = ''
  current.value = { kind: 'cat', name: to }
}

function removeCategory(name: string) {
  if (!window.confirm(`Delete the catalog ${name}? Its channels go back to Other channels.`)) return
  edit(d => deleteCategory(d.profile, name))
}

const catSort = useSortable((from, to) => edit(d => move(d.profile.categories, from, to)))

function moveCurrent(delta: number) {
  if (current.value.kind !== 'cat') return
  const name = current.value.name
  const i = categories.value.findIndex(c => c.name === name)
  edit(d => move(d.profile.categories, i, i + delta))
}

function setOther(v: 'keep' | 'hide') {
  if (profile.value.otherGroups !== v) edit(d => { d.profile.otherGroups = v })
}

// Channel order inside a catalog: the rules keep the order set here
const chSort = useSortable((from, to) => {
  if (current.value.kind !== 'cat') return
  const cat = current.value.name
  const rows = channelRows.value
  const a = rows[from]
  const b = rows[to]
  if (!a || !b) return
  edit(d => {
    const ra = ensureRule(d.profile, a, cat)
    const rb = ensureRule(d.profile, b, cat)
    const ia = d.profile.channels.indexOf(ra)
    const ib = d.profile.channels.indexOf(rb)
    move(d.profile.channels, ia, ib)
  })
})

// ---------- Side panel ----------

const panel = ref<{ name: string; hidden: boolean; list?: string } | null>(null)
let lastChannel: PreviewChannel | null = null

function openChannel(ch: PreviewChannel) { panel.value = { name: ch.name, hidden: false } }
function openHidden(h: { name: string; list: string }) { panel.value = { name: h.name, hidden: true, list: h.list } }

const panelChannel = computed<PreviewChannel>(() => {
  const p = panel.value
  if (!p) return lastChannel ?? { id: '', name: '', streams: [] }
  const key = norm(p.name)
  if (p.hidden) return { id: '', name: p.name, streams: [{ label: '', channel: p.name, list: p.list ?? '' }] }
  for (const c of preview.value?.catalogs ?? []) {
    const hit = c.channels.find(x => norm(x.name) === key)
    if (hit) { lastChannel = hit; return hit }
  }
  // Renamed or moved and the preview has not caught up yet: show the rule
  const rule = ruleFor(profile.value, p.name)
  if (rule) {
    const prev = lastChannel
    return {
      id: prev?.id ?? '',
      name: rule.name,
      logo: rule.logo ?? prev?.logo,
      guide: prev?.guide,
      streams: rule.sources.map(s => ({
        label: s.label ?? '',
        channel: s.match,
        list: s.list ?? prev?.streams.find(x => norm(x.channel) === norm(s.match))?.list ?? '',
      })),
    }
  }
  return lastChannel ?? { id: '', name: p.name, streams: [] }
})

// ---------- Add channels ----------

const add = reactive({ open: false, catalog: '', target: null as PreviewChannel | null })

function openAdd(target: PreviewChannel | null) {
  const cat = target
    ? (ruleFor(profile.value, target.name)?.category ?? preview.value?.catalogs.find(c => c.channels.some(x => norm(x.name) === norm(target.name)))?.name ?? '')
    : current.value.kind === 'cat' ? current.value.name : ''
  add.catalog = cat
  add.target = target
  add.open = true
}
</script>

<style scoped>
.row { display: flex; flex: 1; min-height: 0; }
.row .page { flex: 1; min-width: 0; }
.cz { display: grid; grid-template-columns: 240px 1fr; gap: 20px; align-items: start; }
.split .cz { grid-template-columns: 200px 1fr; }
.split .hide-split { display: none; }
.cats { display: flex; flex-direction: column; gap: 2px; }
.cat { display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 6px 0 4px; border-radius: 8px; color: var(--muted); background: none; border: 0; font: 14px var(--sans); text-align: left; width: 100%; }
button.cat { cursor: pointer; padding-left: 10px; }
button.cat:hover, .cat:hover { color: var(--strong); }
.cat.head { color: var(--strong); font-weight: 500; padding-left: 10px; }
.cat.on { background: var(--hover); color: var(--strong); box-shadow: var(--lift); }
.cat .c { margin-left: auto; font-size: 13px; color: var(--faint); }
.cat .sp { width: 24px; flex-shrink: 0; }
.cat.other { margin-top: 10px; border-top: 1px solid var(--line); border-radius: 0; padding-top: 10px; height: 46px; }
.cat.other.on { border-radius: 0 0 8px 8px; }
.cat-name { flex: 1; min-width: 0; text-align: left; background: none; border: 0; padding: 0; color: inherit; font: inherit; cursor: pointer; height: 100%; }
.cat-edit, .newcat { flex: 1; display: flex; }
.newcat { padding: 0 6px 0 30px; height: 36px; align-items: center; }
.inp.sm { height: 30px; }
.cat-err { padding: 4px 10px; }
.newbtn { justify-content: flex-start; margin-top: 6px; }
.grip-btn { width: 24px; height: 28px; display: inline-flex; align-items: center; justify-content: center; background: none; border: 0; padding: 0; border-radius: 6px; cursor: grab; touch-action: none; color: inherit; flex-shrink: 0; }
.grip-btn:disabled { cursor: default; opacity: .4; }
.dragging { opacity: .5; }
.drop-before { box-shadow: inset 0 2px 0 #a3a3a3; }
.drop-after { box-shadow: inset 0 -2px 0 #a3a3a3; }
tr.drop-before td { box-shadow: inset 0 2px 0 #a3a3a3; }
tr.drop-after td { box-shadow: inset 0 -2px 0 #a3a3a3; }
tr.dragging td { opacity: .5; }
.czmain { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.tool { display: flex; gap: 10px; align-items: center; }
.tool .search { width: 300px; }
.split .tool .search { width: auto; flex: 1; }
.split .tool .gap { display: none; }
.search input::-webkit-search-cancel-button { filter: invert(.6); }
.czt td.chcell { max-width: 0; width: 100%; }
.rowbtn { background: none; border: 0; padding: 0; color: inherit; font: inherit; cursor: pointer; text-align: left; width: 100%; }
.rowbtn:hover .nm { text-decoration: underline; text-underline-offset: 3px; text-decoration-color: rgba(255, 255, 255, .3); }
.czt tbody tr:hover td { background: rgba(255, 255, 255, .02); }
tr.sel td { background: var(--sel) !important; }
tr.sel td .nm { font-weight: 500; }
.emptycell { text-align: center; color: var(--muted); height: 120px; white-space: normal; }
.empty-inline { display: inline-flex; align-items: center; gap: 14px; flex-direction: column; }
.rowp { display: grid; grid-template-columns: 200px 1fr; gap: 16px; align-items: center; padding: 16px 20px; border-top: 1px solid var(--line); }
.rowp.first { border-top: 0; }
.rowp .k { color: var(--muted); }
.seg.w { max-width: 280px; }
.mrow { gap: 10px; align-items: center; }
.mrow-form { display: flex; gap: 10px; flex: 1; }
.picker { flex: 1; position: relative; height: 44px; cursor: pointer; }
.picker select { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; font-size: 16px; }
@media (max-width: 760px) {
  .cz { grid-template-columns: 1fr; }
  .cats { display: none; }
  .tool .search { width: auto; flex: 1; height: 44px; }
  .tool .gap { display: none; }
  .czt thead { display: none; }
  .czt td.r { color: var(--muted); }
  .czt td.r::before { content: "Streams "; color: var(--faint); }
  .rowp { grid-template-columns: 1fr; gap: 10px; }
  .grip-btn { width: 32px; height: 44px; }
  .mrow-form .inp { height: 44px; }
}
</style>
