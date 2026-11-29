<template>
  <TopBar crumb="New configuration" />
  <main class="entry-wrap">
    <div class="entry">
      <div class="entry-head"><LogoMark :size="40" /><h1>New configuration</h1></div>
      <form class="panel" novalidate @submit.prevent="submit">
        <div class="panel-body">
          <div class="f">
            <label for="cfg-name">Name</label>
            <input id="cfg-name" v-model="name" class="inp" maxlength="80" autocomplete="off" :disabled="!!createdId"
              :aria-invalid="!!errors.name" aria-describedby="cfg-name-err">
            <p v-if="errors.name" id="cfg-name-err" class="err-line"><Icon name="x" />{{ errors.name }}</p>
          </div>
          <div class="two">
            <div class="f">
              <label for="cfg-pass">Password</label>
              <input id="cfg-pass" v-model="password" class="inp" type="password" autocomplete="new-password" :disabled="!!createdId"
                :aria-invalid="!!errors.password" aria-describedby="cfg-pass-err">
            </div>
            <div class="f">
              <label for="cfg-pass2">Repeat password</label>
              <input id="cfg-pass2" v-model="password2" class="inp" type="password" autocomplete="new-password" :disabled="!!createdId"
                :aria-invalid="!!errors.password" aria-describedby="cfg-pass-err">
            </div>
          </div>
          <p v-if="errors.password" id="cfg-pass-err" class="err-line"><Icon name="x" />{{ errors.password }}</p>
          <div class="f">
            <span class="lbl" id="cfg-id-label">Configuration ID</span>
            <div class="idbox" aria-labelledby="cfg-id-label">
              <span v-if="createdId" class="strong ell" style="flex:1">{{ createdId }}</span>
              <span v-else class="faint" style="flex:1">Given when you create it</span>
              <button type="button" class="btn quiet icon" :aria-label="copied ? 'ID copied' : 'Copy ID'" :disabled="!createdId" @click="copyId">
                <Icon :name="copied ? 'check' : 'copy'" />
              </button>
            </div>
          </div>
          <p v-if="errors.form" class="err-line" role="alert"><Icon name="x" />{{ errors.form }}</p>
          <div class="actions">
            <a v-if="!createdId" class="btn quiet" href="#/">Cancel</a>
            <span class="gap"></span>
            <button v-if="!createdId" type="submit" class="btn primary" :disabled="busy">{{ busy ? 'Creating…' : 'Create configuration' }}</button>
            <button v-else type="button" class="btn primary" @click="emit('created')">Add lists</button>
          </div>
        </div>
      </form>
    </div>
  </main>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import Icon from '../../shared/Icon.vue'
import LogoMark from '../../shared/LogoMark.vue'
import TopBar from '../components/TopBar.vue'
import { api, session } from '../api'
import { copyText } from '../lib'

const emit = defineEmits<{ created: [] }>()

const name = ref('')
const password = ref('')
const password2 = ref('')
const busy = ref(false)
const createdId = ref('')
const copied = ref(false)
const errors = reactive<{ name?: string; password?: string; form?: string }>({})

async function submit() {
  errors.name = errors.password = errors.form = undefined
  if (!name.value.trim()) errors.name = 'Enter a name for this configuration.'
  if (password.value.length < 10 || password.value.length > 200) errors.password = 'Use a password of 10 to 200 characters.'
  else if (password.value !== password2.value) errors.password = 'The two passwords differ.'
  if (errors.name || errors.password) {
    document.getElementById(errors.name ? 'cfg-name' : 'cfg-pass')?.focus()
    return
  }
  busy.value = true
  try {
    const res = await api.createConfig(name.value.trim(), password.value)
    session.set(res.token)
    createdId.value = res.id
    password.value = password2.value = ''
  } catch (err) {
    errors.form = (err as Error).message
  } finally {
    busy.value = false
  }
}

async function copyId() {
  copied.value = await copyText(createdId.value)
  setTimeout(() => { copied.value = false }, 1600)
}
</script>

<style scoped>
.entry { width: 480px; max-width: 100%; display: flex; flex-direction: column; gap: 24px; }
.entry-head { display: flex; flex-direction: column; gap: 14px; }
.idbox { display: flex; align-items: center; gap: 10px; background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 6px 6px 6px 14px; min-height: 48px; }
.actions { display: flex; gap: 10px; }
@media (max-width: 760px) { .entry { width: 100%; } }
</style>
