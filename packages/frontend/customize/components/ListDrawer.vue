<template>
  <Drawer :open="open" :title="list ? `Edit ${list.name}` : 'Add list'" @close="emit('close')">
    <form id="list-form" class="lform" novalidate @submit.prevent="submit">
      <div class="seg" role="radiogroup" aria-label="List type">
        <button v-for="p in PROVIDERS" :key="p" type="button" role="radio" :aria-checked="f.provider === p" :class="{ on: f.provider === p }" @click="setProvider(p)">
          <Icon :name="PROVIDER_ICON[p]" />{{ PROVIDER_LABEL[p] }}
        </button>
      </div>

      <div class="f">
        <label for="l-name">Name</label>
        <input id="l-name" v-model="f.name" class="inp" maxlength="80" autocomplete="off" :aria-invalid="!!errors.name" aria-describedby="l-name-err">
        <p v-if="errors.name" id="l-name-err" class="err-line"><Icon name="x" />{{ errors.name }}</p>
      </div>

      <template v-if="f.provider === 'xtream'">
        <div class="f">
          <label for="l-url">Server URL</label>
          <input id="l-url" v-model="f.xtreamUrl" class="inp" type="url" placeholder="http://panel.example.com:8080" autocomplete="off"
            :aria-invalid="!!errors.xtreamUrl" aria-describedby="l-url-err">
          <p v-if="errors.xtreamUrl" id="l-url-err" class="err-line"><Icon name="x" />{{ errors.xtreamUrl }}</p>
        </div>
        <div class="two">
          <div class="f">
            <label for="l-user">Username</label>
            <input id="l-user" v-model="f.xtreamUsername" class="inp" autocapitalize="off" spellcheck="false" autocomplete="off"
              :aria-invalid="!!errors.xtreamUsername" aria-describedby="l-user-err">
            <p v-if="errors.xtreamUsername" id="l-user-err" class="err-line"><Icon name="x" />{{ errors.xtreamUsername }}</p>
          </div>
          <div class="f">
            <label for="l-pass">Password</label>
            <input id="l-pass" v-model="f.xtreamPassword" class="inp" type="password" autocomplete="new-password"
              :aria-invalid="!!errors.xtreamPassword" aria-describedby="l-pass-err">
            <p v-if="errors.xtreamPassword" id="l-pass-err" class="err-line"><Icon name="x" />{{ errors.xtreamPassword }}</p>
          </div>
        </div>
        <div class="f">
          <span id="l-output-label" class="lbl">Stream format</span>
          <div class="seg" role="radiogroup" aria-labelledby="l-output-label">
            <button v-for="o in OUTPUTS" :key="o.value" type="button" role="radio" :aria-checked="f.xtreamOutput === o.value"
              :class="{ on: f.xtreamOutput === o.value }" @click="f.xtreamOutput = o.value">{{ o.label }}</button>
          </div>
        </div>
      </template>

      <template v-else-if="f.provider === 'm3u'">
        <div class="f">
          <label for="l-m3u">Playlist URL</label>
          <input id="l-m3u" v-model="f.m3uUrl" class="inp" type="url" placeholder="http://provider.com/get.php?type=m3u_plus" autocomplete="off"
            :aria-invalid="!!errors.m3uUrl" aria-describedby="l-m3u-err">
          <p v-if="errors.m3uUrl" id="l-m3u-err" class="err-line"><Icon name="x" />{{ errors.m3uUrl }}</p>
        </div>
        <div class="f">
          <label for="l-ua">User-Agent</label>
          <input id="l-ua" v-model="f.globalUserAgent" class="inp" placeholder="Default" autocomplete="off" spellcheck="false">
        </div>
      </template>

      <template v-else>
        <div class="two">
          <div class="f">
            <label for="l-country">Countries</label>
            <MultiSelect id="l-country" v-model="countries" :items="iptvOrg.countries"
              placeholder="All countries" placeholder-more="Add a country" :empty-text="iptvOrgError ? 'No list' : 'Loading'" />
          </div>
          <div class="f">
            <label for="l-cat">Categories</label>
            <MultiSelect id="l-cat" v-model="categories" :items="iptvOrg.categories"
              placeholder="All categories" placeholder-more="Add a category" :empty-text="iptvOrgError ? 'No list' : 'Loading'" />
          </div>
        </div>
        <p v-if="iptvOrgError" class="err-line"><Icon name="x" />{{ iptvOrgError }}</p>
      </template>

      <template v-if="f.provider !== 'iptv-org'">
        <button type="button" class="toggle" :aria-expanded="guideOpen" aria-controls="l-guide" @click="guideOpen = !guideOpen">
          <Icon name="right" />Guide options
        </button>
        <div v-show="guideOpen" id="l-guide" class="lform">
          <label class="cbx"><input v-model="f.enableEpg" type="checkbox">Load the program guide</label>
          <div class="two">
            <div class="f">
              <label for="l-offset">Guide time offset (hours)</label>
              <input id="l-offset" v-model.number="f.epgOffsetHours" class="inp" type="number" step="0.25" min="-48" max="48" :disabled="!f.enableEpg"
                :aria-invalid="!!errors.epgOffsetHours" aria-describedby="l-offset-err">
            </div>
            <div class="f">
              <label for="l-epg">Custom guide URL</label>
              <input id="l-epg" v-model="f.epgUrl" class="inp" type="url" :placeholder="f.provider === 'xtream' ? 'The panel guide' : 'The playlist guide'"
                :disabled="!f.enableEpg" :aria-invalid="!!errors.epgUrl" aria-describedby="l-epg-err">
            </div>
          </div>
          <p v-if="errors.epgOffsetHours" id="l-offset-err" class="err-line"><Icon name="x" />{{ errors.epgOffsetHours }}</p>
          <p v-if="errors.epgUrl" id="l-epg-err" class="err-line"><Icon name="x" />{{ errors.epgUrl }}</p>
        </div>
      </template>

      <div class="check" aria-live="polite">
        <div class="kv"><span>Status</span><ListStatus :entry="entry" ok-text="Connected" /></div>
        <div class="kv"><span>Channels</span><Num :entry="entry" field="channels" /></div>
        <div class="kv"><span>Groups</span><Num :entry="entry" field="groups" /></div>
        <div class="kv"><span>With guide</span><Num :entry="entry" field="withGuide" /></div>
      </div>
    </form>

    <template #footer>
      <button type="button" class="btn quiet" @click="emit('close')">Cancel</button>
      <span class="gap"></span>
      <button type="button" class="btn" :disabled="entry?.state === 'loading'" @click="runCheck">{{ entry ? 'Check again' : 'Check' }}</button>
      <button type="submit" form="list-form" class="btn primary">{{ list ? 'Save list' : 'Add list' }}</button>
    </template>
  </Drawer>
</template>

<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import Icon from '../../shared/Icon.vue'
import MultiSelect from '../../shared/MultiSelect.vue'
import { loadIptvOrgOptions, type IptvOrgOptions } from '../../shared/iptvOrg'
import Drawer from './Drawer.vue'
import ListStatus from './ListStatus.vue'
import Num from './Num.vue'
import type { ListCheck, ListConfig, ListProvider } from '../api'
import { checkList, edit, listKey, store } from '../store'
import { isHttpUrl, PROVIDER_ICON, PROVIDER_LABEL, uid } from '../lib'

const props = defineProps<{ open: boolean; list: ListConfig | null }>()
const emit = defineEmits<{ close: [] }>()

const PROVIDERS: ListProvider[] = ['xtream', 'm3u', 'iptv-org']
// Some panels serve HLS playlists whose segments fail while MPEG-TS plays
const OUTPUTS = [
  { value: 'm3u8', label: 'HLS (.m3u8)' },
  { value: 'ts', label: 'MPEG-TS (.ts)' },
] as const

const blank = () => ({
  provider: 'xtream' as ListProvider,
  name: '',
  xtreamUrl: '',
  xtreamUsername: '',
  xtreamPassword: '',
  xtreamOutput: 'm3u8' as 'm3u8' | 'ts',
  m3uUrl: '',
  globalUserAgent: '',
  iptvOrgCountry: '',
  iptvOrgCategory: '',
  enableEpg: true,
  epgOffsetHours: 0 as number | string,
  epgUrl: '',
})

const f = reactive(blank())
const errors = reactive<Record<string, string | undefined>>({})
const guideOpen = ref(false)
const entry = shallowRef<{ state: 'loading' | 'done' | 'error'; result?: ListCheck; error?: string } | undefined>()

watch(() => props.open, open => {
  if (!open) return
  Object.assign(f, blank())
  for (const k of Object.keys(errors)) delete errors[k]
  entry.value = undefined
  const l = props.list
  if (l) {
    Object.assign(f, {
      provider: l.provider,
      name: l.name,
      xtreamUrl: l.xtreamUrl ?? '',
      xtreamUsername: l.xtreamUsername ?? '',
      xtreamPassword: l.xtreamPassword ?? '',
      xtreamOutput: l.xtreamOutput === 'ts' ? 'ts' : 'm3u8',
      m3uUrl: l.m3uUrl ?? '',
      globalUserAgent: l.globalUserAgent ?? '',
      iptvOrgCountry: l.iptvOrgCountry ?? '',
      iptvOrgCategory: l.iptvOrgCategory ?? '',
      enableEpg: !!l.enableEpg,
      epgOffsetHours: l.epgOffsetHours ?? 0,
      epgUrl: l.epgUrl ?? '',
    })
    guideOpen.value = !!(l.epgUrl || l.epgOffsetHours)
    entry.value = store.listChecks[listKey(l)]
  } else {
    guideOpen.value = false
  }
})

// The stored value stays a comma-separated list of codes, as in a Lite install
const splitCodes = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean)
const countries = computed({
  get: () => splitCodes(f.iptvOrgCountry).map(x => x.toUpperCase()),
  set: (v: string[]) => { f.iptvOrgCountry = v.join(',') },
})
const categories = computed({
  get: () => splitCodes(f.iptvOrgCategory).map(x => x.toLowerCase()),
  set: (v: string[]) => { f.iptvOrgCategory = v.join(',') },
})

const iptvOrg = shallowRef<IptvOrgOptions>({ countries: [], categories: [] })
const iptvOrgError = ref('')

watch(() => props.open && f.provider === 'iptv-org', async need => {
  if (!need || iptvOrg.value.countries.length) return
  iptvOrgError.value = ''
  try {
    iptvOrg.value = await loadIptvOrgOptions()
  } catch {
    iptvOrgError.value = 'Cannot load the country and category lists from iptv-org. Saved choices stay; try again later to change them.'
  }
}, { immediate: true })

function setProvider(p: ListProvider) {
  if (f.provider === p) return
  f.provider = p
  f.enableEpg = p === 'xtream'
  entry.value = undefined
  for (const k of Object.keys(errors)) delete errors[k]
}

function build(): ListConfig {
  const base = { id: props.list?.id ?? uid(8), name: f.name.trim(), provider: f.provider }
  const offset = typeof f.epgOffsetHours === 'number' ? f.epgOffsetHours : 0
  const guide = {
    enableEpg: f.enableEpg,
    ...(f.enableEpg && offset ? { epgOffsetHours: offset } : {}),
    ...(f.enableEpg && f.epgUrl.trim() ? { epgUrl: f.epgUrl.trim() } : {}),
  }
  if (f.provider === 'xtream') {
    return {
      ...base, xtreamUrl: f.xtreamUrl.trim().replace(/\/+$/, ''), xtreamUsername: f.xtreamUsername.trim(), xtreamPassword: f.xtreamPassword,
      ...(f.xtreamOutput === 'ts' ? { xtreamOutput: 'ts' as const } : {}), ...guide,
    }
  }
  if (f.provider === 'm3u') {
    return { ...base, m3uUrl: f.m3uUrl.trim(), ...guide, ...(f.globalUserAgent.trim() ? { globalUserAgent: f.globalUserAgent.trim() } : {}) }
  }
  const codes = (s: string, upper: boolean) => s.split(',').map(x => x.trim()).filter(Boolean).map(x => (upper ? x.toUpperCase() : x.toLowerCase())).join(',')
  return {
    ...base,
    ...(codes(f.iptvOrgCountry, true) ? { iptvOrgCountry: codes(f.iptvOrgCountry, true) } : {}),
    ...(codes(f.iptvOrgCategory, false) ? { iptvOrgCategory: codes(f.iptvOrgCategory, false) } : {}),
  }
}

function validate(forCheck: boolean): boolean {
  for (const k of Object.keys(errors)) delete errors[k]
  if (!forCheck && !f.name.trim()) errors.name = 'Enter a name for this list.'
  if (f.provider === 'xtream') {
    if (!isHttpUrl(f.xtreamUrl.trim())) errors.xtreamUrl = 'Enter a URL that starts with http:// or https://.'
    if (!f.xtreamUsername.trim()) errors.xtreamUsername = 'Enter the username.'
    if (!f.xtreamPassword) errors.xtreamPassword = 'Enter the password.'
  } else if (f.provider === 'm3u') {
    if (!isHttpUrl(f.m3uUrl.trim())) errors.m3uUrl = 'Enter a URL that starts with http:// or https://.'
  }
  if (f.provider !== 'iptv-org' && f.enableEpg) {
    const o = f.epgOffsetHours
    if (typeof o !== 'number' || !isFinite(o) || Math.abs(o) > 48) errors.epgOffsetHours = 'Enter a number of hours from -48 to 48.'
    if (f.epgUrl.trim() && !isHttpUrl(f.epgUrl.trim())) errors.epgUrl = 'Enter a URL that starts with http:// or https://.'
  }
  if (errors.epgOffsetHours || errors.epgUrl) guideOpen.value = true
  const first = Object.keys(errors)[0]
  if (first) {
    const ids: Record<string, string> = { name: 'l-name', xtreamUrl: 'l-url', xtreamUsername: 'l-user', xtreamPassword: 'l-pass', m3uUrl: 'l-m3u', epgOffsetHours: 'l-offset', epgUrl: 'l-epg' }
    requestAnimationFrame(() => document.getElementById(ids[first])?.focus())
  }
  return !first
}

async function runCheck() {
  if (!validate(true)) return
  const list = build()
  entry.value = { state: 'loading' }
  entry.value = { ...(await checkList(list, true)) }
}

function submit() {
  if (!validate(false)) return
  const list = build()
  edit(d => {
    const i = d.lists.findIndex(x => x.id === list.id)
    if (i >= 0) d.lists.splice(i, 1, list)
    else d.lists.push(list)
  })
  emit('close')
}
</script>

<style scoped>
.lform { display: flex; flex-direction: column; gap: 16px; }
</style>
