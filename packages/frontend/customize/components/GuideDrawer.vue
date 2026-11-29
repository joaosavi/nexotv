<template>
  <Drawer :open="open" :title="guide ? `Edit ${guide.name}` : 'Add guide'" @close="emit('close')">
    <form id="guide-form" class="gform" novalidate @submit.prevent="submit">
      <div class="f">
        <label for="g-name">Name</label>
        <input id="g-name" v-model="name" class="inp" maxlength="80" autocomplete="off" :aria-invalid="!!errors.name" aria-describedby="g-name-err">
        <p v-if="errors.name" id="g-name-err" class="err-line"><Icon name="x" />{{ errors.name }}</p>
      </div>
      <div class="f">
        <label for="g-url">XMLTV URL</label>
        <input id="g-url" v-model="url" class="inp" type="url" placeholder="https://epg.example.com/guide.xml.gz" autocomplete="off"
          :aria-invalid="!!errors.url" aria-describedby="g-url-err">
        <p v-if="errors.url" id="g-url-err" class="err-line"><Icon name="x" />{{ errors.url }}</p>
      </div>
      <div class="check" aria-live="polite">
        <div class="kv"><span>Status</span><ListStatus :entry="entry" ok-text="Read" /></div>
        <div class="kv"><span>Channels in the guide</span><Num :entry="entry" field="channels" /></div>
        <div class="kv"><span>Matched to your channels</span><Num :entry="entry" field="matched" /></div>
        <div class="kv"><span>Your channels still without guide</span><Num :entry="entry" field="withoutGuide" /></div>
      </div>
      <div v-if="matches.length" class="sec">
        <h3>Matched</h3>
        <div class="check">
          <div v-for="m in matches" :key="m.channel + m.guideId" class="kv">
            <span class="strong ell">{{ m.channel }}</span><span class="muted ell">{{ m.guideId }}</span>
          </div>
        </div>
      </div>
    </form>
    <template #footer>
      <button type="button" class="btn quiet" @click="emit('close')">Cancel</button>
      <span class="gap"></span>
      <button type="button" class="btn" :disabled="entry?.state === 'loading'" @click="runCheck">{{ entry ? 'Check again' : 'Check' }}</button>
      <button type="submit" form="guide-form" class="btn primary">{{ guide ? 'Save guide' : 'Add guide' }}</button>
    </template>
  </Drawer>
</template>

<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import Icon from '../../shared/Icon.vue'
import Drawer from './Drawer.vue'
import ListStatus from './ListStatus.vue'
import Num from './Num.vue'
import type { GuideCheck, GuideConfig } from '../api'
import { checkGuide, edit, store } from '../store'
import { isHttpUrl, uid } from '../lib'

const props = defineProps<{ open: boolean; guide: GuideConfig | null }>()
const emit = defineEmits<{ close: [] }>()

const name = ref('')
const url = ref('')
const errors = reactive<{ name?: string; url?: string }>({})
const entry = shallowRef<{ state: 'loading' | 'done' | 'error'; result?: GuideCheck; error?: string } | undefined>()
const matches = computed(() => entry.value?.result?.matches ?? [])

watch(() => props.open, open => {
  if (!open) return
  name.value = props.guide?.name ?? ''
  url.value = props.guide?.url ?? ''
  errors.name = errors.url = undefined
  entry.value = props.guide ? store.guideChecks[props.guide.url] : undefined
})

function validUrl(): boolean {
  errors.url = isHttpUrl(url.value.trim()) ? undefined : 'Enter a URL that starts with http:// or https://.'
  return !errors.url
}

async function runCheck() {
  errors.name = undefined
  if (!validUrl()) { document.getElementById('g-url')?.focus(); return }
  entry.value = { state: 'loading' }
  entry.value = { ...(await checkGuide(url.value.trim(), true)) }
}

function submit() {
  errors.name = name.value.trim() ? undefined : 'Enter a name for this guide.'
  const okUrl = validUrl()
  if (errors.name || !okUrl) {
    document.getElementById(errors.name ? 'g-name' : 'g-url')?.focus()
    return
  }
  const g: GuideConfig = { id: props.guide?.id ?? uid(8), name: name.value.trim(), url: url.value.trim() }
  edit(d => {
    const i = d.guides.findIndex(x => x.id === g.id)
    if (i >= 0) d.guides.splice(i, 1, g)
    else d.guides.push(g)
  })
  emit('close')
}
</script>

<style scoped>
.gform { display: flex; flex-direction: column; gap: 16px; }
.sec { display: flex; flex-direction: column; gap: 10px; }
.sec .kv > span { max-width: 50%; }
</style>
