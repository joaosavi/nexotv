<template>
  <TopBar />
  <main class="entry-wrap">
    <div class="entry">
      <div class="entry-head"><LogoMark :size="40" /><h1>Set up NexoTV</h1></div>
      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <div class="panel">
        <div class="opt">
          <span class="tile"><Icon name="zap" /></span>
          <span class="t">Lite</span>
          <span class="v">1 list</span>
          <a class="btn" href="/configure">Start Lite</a>
        </div>
        <div class="opt">
          <span class="tile"><Icon name="layers" /></span>
          <span class="t">New configuration</span>
          <span class="v">Several lists</span>
          <a class="btn" :class="{ primary: !openForm }" :href="href('create')">Create</a>
        </div>
        <div class="opt" :style="openForm ? 'border-bottom:0' : ''">
          <span class="tile"><Icon name="key" /></span>
          <span class="t" id="open-title" style="cursor:pointer" @click="toggle">Open configuration</span>
          <button type="button" class="btn quiet icon" :aria-expanded="openForm" aria-controls="open-form"
            :aria-label="openForm ? 'Hide the open form' : 'Show the open form'" @click="toggle">
            <Icon name="chev" :style="openForm ? 'transform:rotate(180deg)' : ''" />
          </button>
        </div>
        <form v-show="openForm" id="open-form" class="open-form" aria-labelledby="open-title" novalidate @submit.prevent="submit">
          <div class="two">
            <div class="f">
              <label for="open-id">Configuration ID</label>
              <input id="open-id" ref="idInput" v-model="id" class="inp" autocomplete="username" autocapitalize="off" spellcheck="false"
                :aria-invalid="!!error" aria-describedby="open-error">
            </div>
            <div class="f">
              <label for="open-pass">Password</label>
              <input id="open-pass" v-model="password" class="inp" type="password" autocomplete="current-password"
                :aria-invalid="!!error" aria-describedby="open-error">
            </div>
          </div>
          <p v-if="error" id="open-error" class="err-line" role="alert"><Icon name="x" />{{ error }}</p>
          <button type="submit" class="btn primary wide" :disabled="busy">{{ busy ? 'Opening…' : 'Open configuration' }}</button>
        </form>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import TopBar from '../components/TopBar.vue'
import { nextTick, ref } from 'vue'
import Icon from '../../shared/Icon.vue'
import LogoMark from '../../shared/LogoMark.vue'
import { api, ApiError, session } from '../api'
import { href } from '../router'

defineProps<{ notice?: string }>()
const emit = defineEmits<{ opened: [] }>()

const openForm = ref(!!(session.id))
const id = ref(session.id)
const password = ref('')
const error = ref('')
const busy = ref(false)
const idInput = ref<HTMLInputElement | null>(null)

async function toggle() {
  openForm.value = !openForm.value
  if (openForm.value) { await nextTick(); idInput.value?.focus() }
}

async function submit() {
  error.value = ''
  if (!id.value.trim() || !password.value) {
    error.value = 'Enter the configuration ID and its password.'
    return
  }
  busy.value = true
  try {
    const res = await api.openSession(id.value.trim(), password.value)
    session.set(res.token)
    password.value = ''
    emit('opened')
  } catch (err) {
    const e = err as ApiError
    if (e.status === 401 || e.status === 429) {
      const left = e.triesLeft
      if (left === 0 || e.status === 429) error.value = 'Too many wrong tries. Wait 15 minutes and try again.'
      else if (typeof left === 'number') error.value = `Wrong ID or password. ${left} ${left === 1 ? 'try' : 'tries'} left before a 15 minute wait.`
      else error.value = 'Wrong ID or password.'
    } else {
      error.value = e.message
    }
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.entry-top { min-height: 100vh; padding-top: 88px; }
.entry { width: 480px; max-width: 100%; display: flex; flex-direction: column; gap: 24px; }
.entry-head { display: flex; flex-direction: column; gap: 14px; }
.opt { display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-bottom: 1px solid var(--line); min-height: 64px; }
.opt .tile { width: 36px; height: 36px; border-radius: 9px; }
.opt .t { flex: 1; color: var(--strong); font-weight: 500; }
.opt .v { color: var(--faint); font-size: 13px; margin-right: 4px; }
.open-form { padding: 4px 16px 16px; display: flex; flex-direction: column; gap: 12px; }
.notice { margin: 0; color: var(--muted); }
@media (max-width: 760px) {
  .entry-top { padding-top: 40px; }
  .entry { width: 100%; }
  .opt .tile { display: none; }
}
</style>
