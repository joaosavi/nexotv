<template>
  <div class="panel-stack">
    <div class="row-actions">
      <button type="button" class="btn" :disabled="!canRun || state === 'loading'" @click="run">
        {{ state === 'loading' ? 'Building preview' : 'Build preview' }}
      </button>
      <span v-if="!canRun" class="hint">Load an install first.</span>
    </div>

    <p v-if="error" class="field-error" role="alert">{{ error }}</p>
    <ul v-if="errors.length" class="error-list">
      <li v-for="e in errors" :key="e">{{ e }}</li>
    </ul>

    <template v-if="result">
      <dl class="props">
        <div><dt>Channels shown</dt><dd>{{ fmt(result.report.channels) }}</dd></div>
        <div><dt>Channels hidden</dt><dd>{{ fmt(result.report.hiddenChannels) }}</dd></div>
        <div><dt>Channels renamed</dt><dd>{{ fmt(result.report.renamedChannels) }}</dd></div>
        <div><dt>Merged channels</dt><dd>{{ fmt(result.report.mergedChannels) }}</dd></div>
        <div><dt>Provider channels merged</dt><dd>{{ fmt(result.report.mergedSources) }}</dd></div>
      </dl>

      <h3 class="sub">Genres in Stremio, in order</h3>
      <ol class="genre-list">
        <li v-for="g in result.genres" :key="g.name">
          <span class="genre-name">{{ g.name }}</span>
          <span class="genre-count">{{ fmt(g.channels) }}</span>
        </li>
      </ol>

      <template v-if="result.report.merges.length">
        <h3 class="sub">Merged channels</h3>
        <ul class="merge-list">
          <li v-for="m in result.report.merges" :key="m">{{ m }}</li>
        </ul>
      </template>

      <h3 class="sub">Rules that match nothing</h3>
      <p v-if="!result.report.unmatched.length" class="hint">None. Every rule matches the current list.</p>
      <ul v-else class="error-list warn">
        <li v-for="u in result.report.unmatched" :key="u">{{ u }}</li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { ApiError, type Api, type Preview, type Profile } from '../api'

const props = defineProps<{ api: Api; profile: Profile; profileName: string; addonUrl: string; canRun: boolean }>()

const state = ref<'idle' | 'loading'>('idle')
const result = ref<Preview | null>(null)
const error = ref('')
const errors = ref<string[]>([])
const nf = new Intl.NumberFormat('pt-BR')
const fmt = (n: number) => nf.format(n)

async function run() {
  state.value = 'loading'
  error.value = ''
  errors.value = []
  try {
    result.value = await props.api.preview(props.addonUrl, props.profileName || 'preview', props.profile)
  } catch (e: any) {
    result.value = null
    error.value = e.message
    errors.value = e instanceof ApiError ? e.errors : []
  } finally {
    state.value = 'idle'
  }
}
</script>
