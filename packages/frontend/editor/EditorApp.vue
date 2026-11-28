<template>
  <div class="page">
    <header class="topbar">
      <a class="brand" href="/configure">
        <svg width="26" height="26" viewBox="0 0 48 48" aria-hidden="true"><rect x="1" y="1" width="46" height="46" rx="11" fill="#1f1f1f" stroke="#2e2e2e"/><path d="M15 34V14l18 20V14" fill="none" stroke="#3ecf8e" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <span class="brand-name">NexoTV</span>
      </a>
      <span class="crumb-sep" aria-hidden="true">/</span>
      <span class="crumb">Curation</span>
      <span class="topbar-gap"></span>
      <button v-if="unlocked" type="button" class="link-btn" @click="lock">Lock</button>
    </header>

    <!-- Password -->
    <main v-if="!unlocked" class="login">
      <form class="login-box" @submit.prevent="unlock">
        <h1>Curation editor</h1>
        <div class="field">
          <label for="pw">Editor password</label>
          <input id="pw" v-model="password" type="password" autocomplete="current-password" :aria-invalid="!!loginError" aria-describedby="pw-error" />
          <p v-if="loginError" id="pw-error" class="field-error" role="alert">{{ loginError }}</p>
        </div>
        <button type="submit" class="btn btn-primary" :disabled="!password || busy === 'login'">
          {{ busy === 'login' ? 'Checking' : 'Unlock' }}
        </button>
      </form>
    </main>

    <!-- Editor -->
    <main v-else class="editor">
      <aside class="side">
        <section class="side-block" aria-labelledby="profile-title">
          <h2 id="profile-title" class="side-title">Profile</h2>
          <div class="field">
            <label for="profile-pick">Saved profiles</label>
            <select id="profile-pick" :value="profileName" @change="openProfile(($event.target as HTMLSelectElement).value)">
              <option value="" disabled>{{ profiles.length ? 'Choose a profile' : 'No profiles yet' }}</option>
              <option v-for="p in profiles" :key="p.name" :value="p.name">{{ p.name }}</option>
              <option v-if="profileName && !profiles.some(p => p.name === profileName)" :value="profileName">{{ profileName }} (not saved)</option>
            </select>
          </div>
          <form class="inline-form" @submit.prevent="createProfile">
            <div class="field">
              <label for="new-profile">New profile</label>
              <input id="new-profile" v-model.trim="newName" type="text" maxlength="40" placeholder="living-room"
                :aria-invalid="!!newNameError" aria-describedby="new-profile-error" />
            </div>
            <button type="submit" class="btn" :disabled="!newName">Create</button>
          </form>
          <p v-if="newNameError" id="new-profile-error" class="field-error">{{ newNameError }}</p>
        </section>

        <section class="side-block" aria-labelledby="source-title">
          <h2 id="source-title" class="side-title">Install</h2>
          <form class="field" @submit.prevent="loadSource">
            <label for="addon-url">Addon URL</label>
            <input id="addon-url" v-model.trim="addonUrl" type="url" class="mono" placeholder="https://…/manifest.json"
              :aria-invalid="!!sourceError" aria-describedby="addon-url-error" />
            <p v-if="sourceError" id="addon-url-error" class="field-error" role="alert">{{ sourceError }}</p>
            <button type="submit" class="btn" :disabled="!addonUrl || busy === 'source'">
              {{ busy === 'source' ? 'Loading channels' : 'Load channels' }}
            </button>
          </form>
          <dl v-if="source" class="props">
            <div><dt>Provider</dt><dd>{{ source.provider }}</dd></div>
            <div><dt>Groups</dt><dd>{{ fmt(source.groups.length) }}</dd></div>
            <div><dt>Channels</dt><dd>{{ fmt(source.channels.length) }}</dd></div>
          </dl>
        </section>

        <section class="side-block" aria-labelledby="save-title">
          <h2 id="save-title" class="side-title">Save</h2>
          <button type="button" class="btn btn-primary" :disabled="!profileName || busy === 'save'" @click="save">
            {{ busy === 'save' ? 'Saving' : 'Save profile' }}
          </button>
          <p class="status" role="status">{{ dirty ? 'Unsaved changes' : saveStatus }}</p>
          <ul v-if="saveErrors.length" class="error-list">
            <li v-for="e in saveErrors" :key="e">{{ e }}</li>
          </ul>
          <button type="button" class="btn" :disabled="!profileName || !addonUrl || dirty || busy === 'link'" @click="makeLink">
            Get install link
          </button>
          <p v-if="!profileName || !addonUrl || dirty" class="hint">Save the profile and load an install to get its link.</p>
          <div v-if="installUrl" class="field">
            <label for="install-url">Install link with this profile</label>
            <input id="install-url" :value="installUrl" type="text" class="mono" readonly @focus="($event.target as HTMLInputElement).select()" />
            <button type="button" class="btn" @click="copyLink">{{ copied ? 'Copied' : 'Copy link' }}</button>
          </div>
          <p v-if="linkError" class="field-error" role="alert">{{ linkError }}</p>
        </section>
      </aside>

      <section class="work" aria-label="Profile rules">
        <p v-if="!profileName" class="empty">Choose a saved profile or create one to start.</p>
        <template v-else>
          <div class="segmented tabs" role="tablist" aria-label="Rules">
            <button v-for="t in TABS" :id="`tab-${t.id}`" :key="t.id" type="button" role="tab" class="seg"
              :class="{ active: tab === t.id }" :aria-selected="tab === t.id" :aria-controls="`panel-${t.id}`"
              @click="tab = t.id">{{ t.label }}</button>
          </div>
          <div :id="`panel-${tab}`" role="tabpanel" :aria-labelledby="`tab-${tab}`">
            <CategoriesPanel v-if="tab === 'categories'" :profile="profile" :groups="source?.groups ?? []" />
            <ChannelsPanel v-else-if="tab === 'channels'" :profile="profile" :profile-name="profileName" :channels="source?.channels ?? []"
              :groups="source?.groups ?? []" :logos="logoUrls" :api="api" @uploaded="(f, u) => (logoUrls[f] = u)" @merged="tab = 'merged'" />
            <MergedPanel v-else-if="tab === 'merged'" :profile="profile" />
            <GroupsPanel v-else-if="tab === 'hidden'" :profile="profile" :groups="source?.groups ?? []" />
            <PreviewPanel v-else :api="api" :profile="profile" :profile-name="profileName" :addon-url="addonUrl" :can-run="!!source" />
          </div>
        </template>
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import CategoriesPanel from './components/CategoriesPanel.vue'
import ChannelsPanel from './components/ChannelsPanel.vue'
import GroupsPanel from './components/GroupsPanel.vue'
import MergedPanel from './components/MergedPanel.vue'
import PreviewPanel from './components/PreviewPanel.vue'
import { ApiError, createApi, emptyProfile, type Profile, type ProfileSummary, type Source } from './api'

const TABS = [
  { id: 'categories', label: 'Categories' },
  { id: 'channels', label: 'Channels' },
  { id: 'merged', label: 'Merged' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'preview', label: 'Preview' },
] as const
type Tab = typeof TABS[number]['id']

const PW_KEY = 'nexotv-curation-pw'
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/

function stored(key: string): string {
  try { return sessionStorage.getItem(key) ?? '' } catch { return '' }
}
function store(key: string, value: string | null) {
  try { value === null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, value) } catch { /* private mode */ }
}

const password = ref(stored(PW_KEY))
const unlocked = ref(false)
const busy = ref<'' | 'login' | 'source' | 'save' | 'link'>('')
const loginError = ref('')
const api = createApi(() => password.value)

const profiles = ref<ProfileSummary[]>([])
const profileName = ref('')
const profile = reactive<Profile>(emptyProfile())
const savedJson = ref(JSON.stringify(emptyProfile()))
const logoUrls = reactive<Record<string, string>>({})
const newName = ref('')
const newNameError = ref('')
const tab = ref<Tab>('categories')

const addonUrl = ref('')
const source = ref<Source | null>(null)
const sourceError = ref('')

const saveStatus = ref('')
const saveErrors = ref<string[]>([])
const installUrl = ref('')
const linkError = ref('')
const copied = ref(false)

const nf = new Intl.NumberFormat('pt-BR')
const fmt = (n: number) => nf.format(n)
const dirty = computed(() => !!profileName.value && JSON.stringify(profile) !== savedJson.value)

function replaceProfile(next: Profile) {
  Object.assign(profile, emptyProfile(), next)
  savedJson.value = JSON.stringify(profile)
}

async function unlock() {
  busy.value = 'login'
  loginError.value = ''
  try {
    await api.session()
    unlocked.value = true
    store(PW_KEY, password.value)
    profiles.value = await api.profiles()
  } catch (e: any) {
    loginError.value = e.message
    store(PW_KEY, null)
  } finally {
    busy.value = ''
  }
}

function lock() {
  if (dirty.value && !confirm('Discard the unsaved changes?')) return
  store(PW_KEY, null)
  password.value = ''
  unlocked.value = false
  profileName.value = ''
}

async function openProfile(name: string) {
  if (dirty.value && !confirm('Discard the unsaved changes?')) return
  try {
    const { profile: p, logos } = await api.profile(name)
    profileName.value = name
    replaceProfile(p)
    for (const k of Object.keys(logoUrls)) delete logoUrls[k]
    for (const f of logos) logoUrls[f] = `/curation/${name}/logos/${f}`
    saveStatus.value = ''
    saveErrors.value = []
    installUrl.value = ''
  } catch (e: any) {
    saveStatus.value = e.message
  }
}

function createProfile() {
  newNameError.value = ''
  if (!NAME.test(newName.value)) {
    newNameError.value = 'Use lowercase letters, digits and dashes, up to 40.'
    return
  }
  if (profiles.value.some(p => p.name === newName.value)) {
    newNameError.value = 'A profile with that name exists. Choose it above.'
    return
  }
  if (dirty.value && !confirm('Discard the unsaved changes?')) return
  profileName.value = newName.value
  replaceProfile(emptyProfile())
  savedJson.value = ''
  newName.value = ''
  saveStatus.value = 'New profile. Save it to create the file.'
  installUrl.value = ''
}

async function loadSource() {
  busy.value = 'source'
  sourceError.value = ''
  try {
    source.value = await api.source(addonUrl.value)
    installUrl.value = ''
  } catch (e: any) {
    source.value = null
    sourceError.value = e.message
  } finally {
    busy.value = ''
  }
}

async function save() {
  busy.value = 'save'
  saveErrors.value = []
  try {
    // Drop categories left without a name rather than failing the save
    profile.categories = profile.categories.filter(c => c.name.trim())
    await api.save(profileName.value, profile)
    savedJson.value = JSON.stringify(profile)
    saveStatus.value = `Saved at ${new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short' }).format(new Date())}`
    profiles.value = await api.profiles()
  } catch (e: any) {
    saveStatus.value = e.message
    saveErrors.value = e instanceof ApiError ? e.errors : []
  } finally {
    busy.value = ''
  }
}

async function makeLink() {
  busy.value = 'link'
  linkError.value = ''
  try {
    installUrl.value = (await api.installLink(addonUrl.value, profileName.value)).url
  } catch (e: any) {
    linkError.value = e.message
  } finally {
    busy.value = ''
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(installUrl.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 1500)
  } catch {
    linkError.value = 'Copy did not work here. Select the link and copy it by hand.'
  }
}

function warnUnsaved(e: BeforeUnloadEvent) {
  if (dirty.value) e.preventDefault()
}

onMounted(() => {
  window.addEventListener('beforeunload', warnUnsaved)
  if (password.value) unlock()
})
onBeforeUnmount(() => window.removeEventListener('beforeunload', warnUnsaved))
</script>
