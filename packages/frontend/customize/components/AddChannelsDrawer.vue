<template>
  <Drawer :open="open" :title="target ? `Add streams to ${target.name}` : `Add to ${catalog}`" bare @close="emit('close')">
    <div class="filters">
      <label class="inp search"><Icon name="search" class="faint" /><input v-model="query" type="search" placeholder="Search" aria-label="Search provider channels"></label>
      <select v-model="listFilter" class="inp lists" aria-label="List">
        <option value="">All lists</option>
        <option v-for="l in providerLists" :key="l.id" :value="l.id">{{ l.name }}</option>
      </select>
    </div>

    <div class="tree" role="tree" aria-label="Provider channels">
      <template v-if="store.channelsState === 'loading' || store.channelsState === 'idle'">
        <div v-for="n in 6" :key="n" class="grp"><Icon name="right" class="faint" /><span class="cbox"></span><span class="sk" style="width:140px"></span><span class="num2"></span></div>
      </template>
      <div v-else-if="store.channelsState === 'error'" class="empty">
        <h2>Cannot load the channels</h2>
        <p class="muted" style="margin:0;text-align:center">{{ store.channelsError }}</p>
        <button type="button" class="btn primary" @click="loadChannels(true)">Try again</button>
      </div>
      <div v-else-if="!groups.length" class="empty">
        <h2>{{ query ? 'No channel matches the search' : 'No channels in your lists' }}</h2>
      </div>
      <template v-else>
        <template v-for="g in groups" :key="g.key">
          <div class="grp" role="treeitem" :aria-expanded="g.expanded" :aria-level="1">
            <button type="button" class="chev" :aria-label="g.expanded ? `Collapse ${g.name}` : `Expand ${g.name}`" @click="toggleGroup(g.key)">
              <Icon name="chev" class="faint" :style="g.expanded ? '' : 'transform:rotate(-90deg)'" />
            </button>
            <label class="cbwrap"><input type="checkbox" class="cbox" :aria-label="`Select all of ${g.name}`" :checked="g.state === 'all'" :indeterminate.prop="g.state === 'some'"
              :disabled="!g.selectable" @change="toggleAll(g)"></label>
            <span class="gt"><span class="nm ell">{{ g.name }}</span><span class="cnt ell">{{ g.listName }}</span></span>
            <span class="lock">{{ g.selectable ? '' : 'All in channels' }}</span>
            <span class="num2">{{ fmt(g.total) }}</span>
          </div>
          <template v-if="g.expanded">
            <label v-for="c in g.shown" :key="c.key" class="grp child" role="treeitem" :aria-level="2" :class="{ dis: !!c.usedIn }">
              <input type="checkbox" class="cbox" :checked="!!c.usedIn || selected.has(c.key)" :disabled="!!c.usedIn" @change="toggleOne(c)">
              <span class="ell" :class="{ faint: !!c.usedIn }">{{ c.name }}</span>
              <span v-if="c.usedIn" class="cnt ell">In {{ c.usedIn }}</span>
            </label>
            <div v-if="g.more" class="grp child faint">{{ fmt(g.more) }} more, search to narrow</div>
          </template>
        </template>
      </template>
    </div>

    <div v-if="results.length" class="result" aria-live="polite">
      <span class="t">Result</span>
      <div v-for="r in results" :key="r.key" class="kv">
        <span class="who">
          <span class="tile sm"><ChannelLogo :src="r.logo" /></span>
          <label class="pick">
            <span class="sr-only">Destination for {{ r.label }}</span>
            <select :value="r.dest" :disabled="!!target" @change="setDest(r.key, ($event.target as HTMLSelectElement).value)">
              <option value="new">New channel: {{ r.newName }}</option>
              <option v-for="c in catalogChannels" :key="c.name" :value="`ch:${c.name}`">{{ c.name }}</option>
            </select>
          </label>
        </span>
        <span>Streams {{ fmt(r.from) }} to {{ fmt(r.to) }}</span>
      </div>
    </div>

    <template #footer>
      <button type="button" class="btn quiet" @click="emit('close')">Cancel</button>
      <span class="gap"></span>
      <button type="button" class="btn primary" :disabled="!selected.size" @click="apply">
        {{ selected.size ? `Add ${fmt(selected.size)} ${selected.size === 1 ? 'channel' : 'channels'}` : 'Add channels' }}
      </button>
    </template>
  </Drawer>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import Icon from '../../shared/Icon.vue'
import Drawer from './Drawer.vue'
import ChannelLogo from './ChannelLogo.vue'
import type { PreviewChannel } from '../api'
import { edit, loadChannels, store } from '../store'
import { baseName, fmt, markerOf, normalizeName } from '../lib'
import { addSources, ruleFor } from '../profile'

const props = defineProps<{ open: boolean; catalog: string; target: PreviewChannel | null }>()
const emit = defineEmits<{ close: [] }>()

const MAX_SHOWN = 300
const norm = normalizeName

interface Pick { key: string; listId: string; name: string; logo?: string }

const query = ref('')
const listFilter = ref('')
const expanded = reactive(new Set<string>())
const selected = reactive(new Map<string, Pick>())
const destOverride = reactive(new Map<string, string>())

watch(() => props.open, open => {
  if (!open) return
  query.value = ''
  listFilter.value = ''
  expanded.clear()
  selected.clear()
  destOverride.clear()
  loadChannels()
})

const providerLists = computed(() => store.channels?.lists ?? [])

/** Provider channel name to the channel that already streams it. Rules match by name, in every list. */
const usedBy = computed(() => {
  const map = new Map<string, string>()
  for (const cat of store.preview?.catalogs ?? []) {
    for (const ch of cat.channels) for (const s of ch.streams) map.set(`${s.list}\u0000${norm(s.channel)}`, ch.name)
  }
  for (const r of store.data.profile.channels) for (const s of r.sources) if (s.list && !map.has(`${s.list}\u0000${norm(s.match)}`)) map.set(`${s.list}\u0000${norm(s.match)}`, r.name)
  return map
})

const groups = computed(() => {
  const q = norm(query.value)
  const out: Array<{
    key: string; name: string; listName: string; total: number; expanded: boolean; selectable: boolean
    state: 'none' | 'some' | 'all'; shown: Array<Pick & { usedIn?: string }>; more: number; all: Array<Pick & { usedIn?: string }>
  }> = []
  let budget = MAX_SHOWN
  for (const l of providerLists.value) {
    if (listFilter.value && l.id !== listFilter.value) continue
    for (const g of l.groups) {
      const key = `${l.id}\u0000${g.name}`
      const matchGroup = q && norm(g.name).includes(q)
      const chans = g.channels
        .filter(c => !q || matchGroup || norm(c.name).includes(q))
        .map(c => ({ key: `${l.id}\u0000${c.name}`, listId: l.id, name: c.name, logo: c.logo, usedIn: usedBy.value.get(`${l.id}\u0000${norm(c.name)}`) }))
      if (!chans.length) continue
      const isOpen = expanded.has(key) || (!!q && !matchGroup)
      const free = chans.filter(c => !c.usedIn)
      const picked = free.filter(c => selected.has(c.key)).length
      const shown = isOpen ? chans.slice(0, Math.max(0, budget)) : []
      if (isOpen) budget -= shown.length
      out.push({
        key, name: g.name, listName: l.name, total: chans.length, expanded: isOpen, selectable: free.length > 0,
        state: picked === 0 ? 'none' : picked === free.length ? 'all' : 'some',
        shown, more: isOpen ? chans.length - shown.length : 0, all: chans,
      })
    }
  }
  return out
})

// The first group opens by itself, so the drawer never starts as a wall of closed rows
watch(() => [props.open, store.channelsState], () => {
  if (props.open && store.channelsState === 'done' && !expanded.size && groups.value[0]) expanded.add(groups.value[0].key)
})

function toggleGroup(key: string) {
  if (expanded.has(key)) expanded.delete(key)
  else expanded.add(key)
}

function toggleOne(c: Pick & { usedIn?: string }) {
  if (c.usedIn) return
  if (selected.has(c.key)) selected.delete(c.key)
  else selected.set(c.key, { key: c.key, listId: c.listId, name: c.name, logo: c.logo })
}

function toggleAll(g: { state: string; all: Array<Pick & { usedIn?: string }> }) {
  const free = g.all.filter(c => !c.usedIn)
  if (g.state === 'all') free.forEach(c => selected.delete(c.key))
  else free.forEach(c => selected.set(c.key, { key: c.key, listId: c.listId, name: c.name, logo: c.logo }))
}

const catalogChannels = computed<PreviewChannel[]>(() => store.preview?.catalogs.find(c => c.name === props.catalog)?.channels ?? [])

/** Selected provider channels grouped by the channel they land in. */
const results = computed(() => {
  const byBase = new Map<string, Pick[]>()
  for (const p of selected.values()) {
    const k = props.target ? 'target' : norm(baseName(p.name))
    byBase.set(k, [...(byBase.get(k) ?? []), p])
  }
  return [...byBase.entries()].map(([key, picks]) => {
    const newName = baseName(picks[0].name)
    let dest = destOverride.get(key)
    if (props.target) dest = `ch:${props.target.name}`
    if (!dest) {
      const hit = catalogChannels.value.find(c => norm(baseName(c.name)) === key || norm(c.name) === key)
      dest = hit ? `ch:${hit.name}` : 'new'
    }
    const destChannel = dest.startsWith('ch:')
      ? (props.target && norm(props.target.name) === norm(dest.slice(3)) ? props.target : catalogChannels.value.find(c => c.name === dest!.slice(3)))
      : undefined
    const existingNames = new Set(destChannel ? (ruleFor(store.data.profile, destChannel.name)?.sources.map(s => `${s.list ?? ''}\u0000${norm(s.match)}`) ?? destChannel.streams.map(s => `${s.list}\u0000${norm(s.channel)}`)) : [])
    const from = existingNames.size
    const uniqueNew = new Set(picks.map(p => `${p.listId}\u0000${norm(p.name)}`).filter(n => !existingNames.has(n)))
    return {
      key, picks, newName, dest, destChannel,
      label: destChannel?.name ?? newName,
      logo: destChannel?.logo ?? picks.find(p => p.logo)?.logo,
      from, to: from + uniqueNew.size,
    }
  })
})

function setDest(key: string, value: string) {
  destOverride.set(key, value)
}

function apply() {
  if (!selected.size || !props.catalog) return
  const rows = results.value
  edit(d => {
    for (const r of rows) {
      const sources = r.picks.map(p => {
        const label = markerOf(p.name)
        return { match: p.name, list: p.listId, ...(label ? { label } : {}) }
      })
      addSources(d.profile, { target: r.destChannel, newName: r.newName, catalog: props.catalog, sources })
    }
  })
  emit('close')
}
</script>

<style scoped>
.filters { padding: 16px 20px; display: flex; gap: 10px; border-bottom: 1px solid var(--line); }
.filters .search { flex: 1; }
.filters .lists { width: 140px; flex-shrink: 0; }
.tree { flex: 1; overflow: auto; min-height: 0; }
.lock { width: 104px; flex-shrink: 0; text-align: right; font-size: 13px; color: var(--faint); white-space: nowrap; }
.cbwrap { display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; }
.grp { display: flex; align-items: center; gap: 10px; height: 42px; padding: 0 20px; border-bottom: 1px solid var(--line); color: var(--strong); }
.grp.child { padding-left: 50px; cursor: pointer; }
.grp.child.dis { cursor: default; }
.grp .nm { color: var(--strong); }
.chev { width: 20px; height: 28px; display: inline-flex; align-items: center; justify-content: center; background: none; border: 0; padding: 0; margin-left: -2px; cursor: pointer; border-radius: 6px; }
.gt { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; }
.cnt { margin-left: auto; font-size: 13px; color: var(--faint); flex-shrink: 0; max-width: 45%; }
.num2 { font-size: 13px; color: var(--faint); min-width: 24px; text-align: right; }
.cbox { appearance: none; width: 16px; height: 16px; margin: 0; border: 1px solid #525252; border-radius: 4px; flex-shrink: 0; display: inline-grid; place-content: center; background: none; cursor: pointer; }
span.cbox { display: inline-block; }
.cbox:checked, .cbox:indeterminate { background: #fafafa; border-color: #fafafa; }
.cbox:checked::after { content: ""; width: 9px; height: 5px; border-left: 2px solid #0a0a0a; border-bottom: 2px solid #0a0a0a; transform: translateY(-1px) rotate(-45deg); }
.cbox:indeterminate::after { content: ""; width: 8px; height: 2px; background: #0a0a0a; }
.cbox:disabled { background: #333; border-color: #333; cursor: default; }
.cbox:disabled:checked::after { border-color: #8f8f8f; }
.result { padding: 10px 20px 4px; border-top: 1px solid var(--line); display: flex; flex-direction: column; max-height: 40%; overflow: auto; }
.result .t { font-size: 13px; color: var(--faint); }
.result .kv { min-height: 36px; }
.result .kv > span:last-child { white-space: nowrap; }
.tile.sm { width: 24px; height: 24px; border-radius: 6px; }
.tile.sm img { width: 18px; height: 18px; }
.pick { position: relative; display: inline-flex; min-width: 0; }
.pick select { appearance: none; height: 30px; padding: 0 28px 0 8px; border: 1px solid var(--border); border-radius: 7px; background: var(--surface); color: var(--strong); font: 14px var(--sans); max-width: 260px; text-overflow: ellipsis; cursor: pointer;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%239b9b9b' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 8px center; background-size: 14px; }
.pick select:disabled { opacity: 1; cursor: default; }
.empty { display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 56px 20px; }
@media (max-width: 760px) {
  .filters .search, .filters .lists { height: 44px; }
  .gt { flex-direction: column; align-items: flex-start; gap: 0; line-height: 1.3; }
  .gt .cnt { margin-left: 0; max-width: 100%; }
  .grp { height: auto; min-height: 48px; padding-top: 2px; padding-bottom: 2px; }
  .chev { width: 44px; height: 44px; }
  .lock { width: auto; }
  .cbwrap { width: 44px; height: 44px; margin: 0 -14px; }
  .result .kv { flex-direction: column; align-items: flex-start; gap: 4px; padding: 6px 0; }
}
</style>
