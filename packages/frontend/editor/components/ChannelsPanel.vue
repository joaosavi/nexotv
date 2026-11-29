<template>
  <div class="panel-stack">
    <div class="filters">
      <div class="field">
        <label for="ch-search">Search</label>
        <input id="ch-search" v-model="query" type="text" placeholder="Channel name" @input="page = 0" />
      </div>
      <div class="field">
        <label for="ch-group">Provider group</label>
        <select id="ch-group" v-model="group" @change="page = 0">
          <option value="">All groups</option>
          <option v-for="g in groups" :key="g.name" :value="g.name">{{ g.name }} ({{ g.channels }})</option>
        </select>
      </div>
    </div>

    <div v-if="channels.length" class="row-actions merge-bar">
      <span class="hint">Selected {{ selected.length }}</span>
      <button type="button" class="btn" :disabled="selected.length < 2" @click="mergeSelected"><Icon name="merge" /> Merge into one channel</button>
      <button v-if="selected.length" type="button" class="btn" @click="selected = []">Clear selection</button>
    </div>

    <p v-if="!channels.length" class="empty">Load an install to list its channels.</p>
    <p v-else-if="!filtered.length" class="empty">No channel matches the search.</p>

    <div v-else class="ch-table" role="table" aria-label="Channels">
      <div class="ch-row ch-headrow" role="row">
        <span role="columnheader">Logo</span>
        <span role="columnheader">Provider channel</span>
        <span role="columnheader">Shown as</span>
        <span role="columnheader">Category</span>
        <span role="columnheader">Hide</span>
      </div>
      <div v-for="(c, i) in visible" :key="c.name + c.group" class="ch-row" role="row" :class="{ hidden: isHidden(c) }">
        <span class="ch-logo" role="cell">
          <img v-if="logoOf(c)" :src="logoOf(c)!" alt="" loading="lazy" />
          <span v-else class="logo-none" aria-hidden="true"></span>
          <label class="icon-btn upload" :aria-label="`Upload a logo for ${c.name}`" :class="{ busy: uploading === c.name }">
            <Icon name="upload" />
            <input type="file" accept="image/png,image/webp" :disabled="!profileName || uploading !== null" @change="upload(c, $event)" />
          </label>
        </span>
        <span class="ch-source" role="cell">
          <label class="pick-row">
            <input type="checkbox" :checked="selected.includes(c.name)" :disabled="!!mergedInto(c)" @change="toggleSelected(c)" />
            <span class="ch-name">{{ c.name }}</span>
            <span class="sr-only">Select to merge</span>
          </label>
          <span class="ch-group">{{ mergedInto(c) ? `Merged into ${mergedInto(c)!.name}` : c.group }}</span>
        </span>
        <span role="cell" class="ch-cell">
          <label class="mob-label" :for="`shown-${page}-${i}`">Shown as</label>
          <input :id="`shown-${page}-${i}`" type="text" maxlength="200" :placeholder="c.name" :value="ruleOf(c)?.name === c.name ? '' : ruleOf(c)?.name ?? ''"
            :disabled="!!mergedInto(c)" :title="mergedInto(c) ? 'Edit merged channels in the Merged tab' : undefined"
            @change="rename(c, ($event.target as HTMLInputElement).value)" />
        </span>
        <span role="cell" class="ch-cell">
          <label class="mob-label" :for="`cat-${page}-${i}`">Category</label>
          <select :id="`cat-${page}-${i}`" :value="ruleOf(c)?.category ?? ''" :disabled="!!mergedInto(c)" @change="setCategory(c, ($event.target as HTMLSelectElement).value)">
            <option value="">From its group</option>
            <option v-for="cat in categoryNames" :key="cat" :value="cat">{{ cat }}</option>
          </select>
        </span>
        <span role="cell" class="ch-cell ch-hide">
          <label class="check">
            <input type="checkbox" :checked="isHidden(c)" @change="toggleHidden(c)" />
            <span class="check-box" aria-hidden="true"><svg width="10" height="10" viewBox="0 0 12 12"><path d="M2 6.5 5 9l5-6" fill="none" stroke="currentColor" stroke-width="2"/></svg></span>
            <span class="mob-label" aria-hidden="true">Hide</span><span class="sr-only">Hide {{ c.name }}</span>
          </label>
        </span>
      </div>
    </div>

    <p v-if="uploadError" class="field-error" role="alert">{{ uploadError }}</p>

    <div v-if="pages > 1" class="pager">
      <button type="button" class="btn" :disabled="page === 0" @click="page--">Previous</button>
      <span class="pager-text">Page {{ page + 1 }} of {{ pages }}</span>
      <button type="button" class="btn" :disabled="page >= pages - 1" @click="page++">Next</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from './Icon.vue'
import { normalizeName, type Api, type ChannelRule, type Profile, type SourceChannel, type SourceGroup } from '../api'

const props = defineProps<{
  profile: Profile
  profileName: string
  channels: SourceChannel[]
  groups: SourceGroup[]
  logos: Record<string, string>
  api: Api
}>()
const emit = defineEmits<{ uploaded: [file: string, url: string]; merged: [] }>()

const PAGE_SIZE = 50
const query = ref('')
const group = ref('')
const page = ref(0)
const uploading = ref<string | null>(null)
const selected = ref<string[]>([])
const uploadError = ref('')

const filtered = computed(() => {
  const q = normalizeName(query.value)
  return props.channels.filter(c => (!group.value || c.group === group.value) && (!q || normalizeName(c.name).includes(q)))
})
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE_SIZE)))
const visible = computed(() => filtered.value.slice(page.value * PAGE_SIZE, (page.value + 1) * PAGE_SIZE))
const categoryNames = computed(() => props.profile.categories.map(c => c.name).filter(Boolean))

function ruleOf(c: SourceChannel): ChannelRule | undefined {
  const key = normalizeName(c.name)
  return props.profile.channels.find(r => r.sources.some(s => normalizeName(s.match) === key))
}

/** The merged channel (a rule with several sources) a provider channel belongs to. */
function mergedInto(c: SourceChannel): ChannelRule | undefined {
  const rule = ruleOf(c)
  return rule && rule.sources.length > 1 ? rule : undefined
}

function toggleSelected(c: SourceChannel) {
  const at = selected.value.indexOf(c.name)
  if (at >= 0) selected.value.splice(at, 1)
  else selected.value.push(c.name)
}

/** One rule with the selected channels as sources, in the order they were ticked. */
function mergeSelected() {
  const names = [...selected.value]
  const keys = new Set(names.map(normalizeName))
  // A channel already renamed alone joins the merge, and its guide id goes with it
  const joining = props.profile.channels.filter(r => r.sources.length === 1 && keys.has(normalizeName(r.sources[0].match)))
  const guide = joining.map(r => r.guide).find(Boolean)
  props.profile.channels = props.profile.channels.filter(r => !joining.includes(r))
  const first = names[0].replace(/\s+(4k|uhd|fhd|hd\s*\+|hd|sd)$/i, '').replace(/\+$/, '').trim() || names[0]
  props.profile.channels.push({ name: first, ...(guide ? { guide } : {}), sources: names.map(match => ({ match })) })
  selected.value = []
  emit('merged')
}

function ensureRule(c: SourceChannel): ChannelRule {
  const found = ruleOf(c)
  if (found) return found
  const rule: ChannelRule = { name: c.name, sources: [{ match: c.name }] }
  props.profile.channels.push(rule)
  return rule
}

/** A rule that changes nothing is removed, so the file only lists real edits. */
function prune(rule: ChannelRule) {
  if (rule.sources.length === 1 && rule.name === rule.sources[0].match && !rule.category && !rule.logo && !rule.guide && !rule.sources[0].label) {
    props.profile.channels.splice(props.profile.channels.indexOf(rule), 1)
  }
}

function rename(c: SourceChannel, value: string) {
  const rule = ensureRule(c)
  rule.name = value.trim() || c.name
  prune(rule)
}

function setCategory(c: SourceChannel, value: string) {
  const rule = ensureRule(c)
  if (value) rule.category = value
  else delete rule.category
  prune(rule)
}

function isHidden(c: SourceChannel) {
  const key = normalizeName(c.name)
  return props.profile.hideChannels.some(n => normalizeName(n) === key)
}

function toggleHidden(c: SourceChannel) {
  const key = normalizeName(c.name)
  const at = props.profile.hideChannels.findIndex(n => normalizeName(n) === key)
  if (at >= 0) props.profile.hideChannels.splice(at, 1)
  else props.profile.hideChannels.push(c.name)
}

function logoOf(c: SourceChannel): string | null {
  const logo = ruleOf(c)?.logo
  if (logo) return /^https?:\/\//i.test(logo) ? logo : props.logos[logo] ?? `/curation/${props.profileName}/logos/${logo}`
  return c.logo
}

function fileNameFor(c: SourceChannel, type: string) {
  const slug = normalizeName(ruleOf(c)?.name ?? c.name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 58) || 'logo'
  return `${slug}.${type === 'image/webp' ? 'webp' : 'png'}`
}

async function upload(c: SourceChannel, event: Event) {
  const input = event.target as HTMLInputElement
  const image = input.files?.[0]
  input.value = ''
  if (!image) return
  uploadError.value = ''
  if (image.type !== 'image/png' && image.type !== 'image/webp') {
    uploadError.value = `${image.name}: choose a PNG or WebP image.`
    return
  }
  if (image.size > 200 * 1024) {
    uploadError.value = `${image.name} is ${Math.round(image.size / 1024)} KB; the limit is 200 KB.`
    return
  }
  uploading.value = c.name
  try {
    const file = fileNameFor(c, image.type)
    const { url } = await props.api.uploadLogo(props.profileName, file, image)
    ensureRule(c).logo = file
    emit('uploaded', file, `${url}?v=${Date.now()}`)
  } catch (e: any) {
    uploadError.value = `${c.name}: ${e.message}`
  } finally {
    uploading.value = null
  }
}
</script>
