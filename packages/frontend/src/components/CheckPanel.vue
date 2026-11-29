<template>
  <div class="check" aria-live="polite">
    <div class="kv"><span>Status</span><span class="st" :class="statusClass" role="status"><i></i>{{ statusText }}</span></div>
    <template v-if="state.result">
      <div class="kv"><span>Channels</span><span>{{ count(state.result.channels) }}</span></div>
      <div class="kv"><span>With guide</span><span>{{ count(state.result.channelsWithGuide) }}</span></div>
    </template>
  </div>
  <ul v-if="notes.length" class="check-notes">
    <li v-for="row in notes" :key="row.key" :class="row.status === 'fail' ? 'err-line' : 'muted'">
      <Icon v-if="row.status === 'fail'" name="x" />{{ row.label }}: {{ row.detail }}
    </li>
  </ul>

  <div class="lite-actions">
    <template v-if="state.phase === 'passed' && state.manifestUrl">
      <button type="submit" class="btn">Check again</button>
      <span class="gap"></span>
      <button type="button" class="btn" @click="copyManifest"><Icon :name="copied ? 'check' : 'copy'" />{{ copyLabel }}</button>
      <a class="btn primary" :href="state.stremioUrl">Install in Stremio</a>
    </template>
    <template v-else>
      <button type="button" class="btn quiet" @click="emit('reset')">Reset</button>
      <span class="gap"></span>
      <button type="submit" class="btn primary" :id="submitId" :disabled="state.phase === 'running'">
        {{ state.phase === 'running' ? 'Checking…' : 'Check and install' }}
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '../../shared/Icon.vue'
import { useSourceCheck } from '../composables/useSourceCheck'

defineProps<{ submitId?: string }>()
const emit = defineEmits<{ reset: [] }>()

const { state, elapsedMs } = useSourceCheck()

const seconds = computed(() => `${(elapsedMs.value / 1000).toFixed(1)} s`)

const statusClass = computed(() => ({ running: 'run', passed: 'ok', failed: 'err', idle: '' }[state.phase]))
const statusText = computed(() => {
  switch (state.phase) {
    case 'running': return `Checking ${seconds.value}`
    case 'passed': return 'Connected'
    case 'failed': return 'Failed'
    default: return 'Not checked'
  }
})

// Failed steps say what to fix; skipped steps (a link without encryption) say what is missing
const notes = computed(() => state.rows.filter(r => r.status === 'fail' || r.status === 'skip'))

const fmt = new Intl.NumberFormat('en-US')
function count(n: number | undefined) {
  return n === undefined ? '' : fmt.format(n)
}

const copied = ref(false)
const copyLabel = ref('Copy link')
async function copyManifest() {
  try {
    await navigator.clipboard.writeText(state.manifestUrl)
    copied.value = true
    copyLabel.value = 'Copied'
  } catch {
    copyLabel.value = 'Copy failed'
  }
  setTimeout(() => { copied.value = false; copyLabel.value = 'Copy link' }, 1600)
}
</script>
