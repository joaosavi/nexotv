<template>
  <Drawer :open="open" title="Change password" @close="emit('close')">
    <form id="pw-form" class="pform" novalidate @submit.prevent="submit">
      <div class="f">
        <label for="pw-cur">Current password</label>
        <input id="pw-cur" v-model="current" class="inp" type="password" autocomplete="current-password" :aria-invalid="!!errors.current" aria-describedby="pw-cur-err">
        <p v-if="errors.current" id="pw-cur-err" class="err-line"><Icon name="x" />{{ errors.current }}</p>
      </div>
      <div class="f">
        <label for="pw-new">New password</label>
        <input id="pw-new" v-model="next" class="inp" type="password" autocomplete="new-password" :aria-invalid="!!errors.next" aria-describedby="pw-new-err">
      </div>
      <div class="f">
        <label for="pw-new2">Repeat new password</label>
        <input id="pw-new2" v-model="next2" class="inp" type="password" autocomplete="new-password" :aria-invalid="!!errors.next" aria-describedby="pw-new-err">
        <p v-if="errors.next" id="pw-new-err" class="err-line"><Icon name="x" />{{ errors.next }}</p>
      </div>
      <p v-if="errors.form" class="err-line" role="alert"><Icon name="x" />{{ errors.form }}</p>
    </form>
    <template #footer>
      <button type="button" class="btn quiet" @click="emit('close')">Cancel</button>
      <span class="gap"></span>
      <button type="submit" form="pw-form" class="btn primary" :disabled="busy">{{ busy ? 'Changing…' : 'Change password' }}</button>
    </template>
  </Drawer>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import Icon from '../../shared/Icon.vue'
import Drawer from './Drawer.vue'
import { api, ApiError, session } from '../api'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; changed: [] }>()

const current = ref('')
const next = ref('')
const next2 = ref('')
const busy = ref(false)
const errors = reactive<{ current?: string; next?: string; form?: string }>({})

watch(() => props.open, open => {
  if (!open) return
  current.value = next.value = next2.value = ''
  errors.current = errors.next = errors.form = undefined
})

async function submit() {
  errors.current = errors.next = errors.form = undefined
  if (!current.value) errors.current = 'Enter the current password.'
  if (next.value.length < 10 || next.value.length > 200) errors.next = 'Use a password of 10 to 200 characters.'
  else if (next.value !== next2.value) errors.next = 'The two passwords differ.'
  if (errors.current || errors.next) return
  busy.value = true
  try {
    const { token } = await api.changePassword(current.value, next.value)
    session.set(token)
    emit('changed')
  } catch (err) {
    const e = err as ApiError
    if (e.status === 401 || e.status === 403) {
      errors.current = typeof e.triesLeft === 'number' ? `Wrong password. ${e.triesLeft} ${e.triesLeft === 1 ? 'try' : 'tries'} left before a 15 minute wait.` : 'Wrong password.'
    } else errors.form = e.message
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.pform { display: flex; flex-direction: column; gap: 16px; }
</style>
