<template>
  <EntryView v-if="route === 'entry'" :notice="notice" @opened="onOpened" />
  <CreateView v-else-if="route === 'create'" @created="onOpened" />
  <AppShell v-else />
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { session } from './api'
import { go, route } from './router'
import { load, reset, store } from './store'
import EntryView from './views/EntryView.vue'
import CreateView from './views/CreateView.vue'
import AppShell from './views/AppShell.vue'

const notice = ref('')

session.onExpired(() => {
  reset()
  notice.value = 'Your session ended. Open the configuration again.'
  go('entry')
})

function onOpened() {
  notice.value = ''
  reset()
  go('lists')
}

// The app screens need a session; the entry screen sends an open session to Lists
watch(route, r => {
  const inApp = r === 'lists' || r === 'customize' || r === 'install'
  if (inApp && !session.token) { go('entry'); return }
  if (r === 'entry' && session.token && !notice.value) { go('lists'); return }
  if (inApp && store.phase === 'idle') load()
}, { immediate: true })
</script>
