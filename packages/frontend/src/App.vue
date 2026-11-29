<template>
  <TheHeader :reconfigure="!!decodedConfig" />
  <main class="entry-wrap">
    <section class="lite" aria-labelledby="page-title">
      <h1 id="page-title">Lite</h1>
      <div class="panel">
        <div class="panel-body">
          <div class="seg" role="radiogroup" aria-label="Source type">
            <button v-for="t in TABS" :key="t.id" type="button" role="radio"
              :class="{ on: activeTab === t.id }" :aria-checked="activeTab === t.id"
              @click="selectTab(t.id)"><Icon :name="t.icon" />{{ t.label }}</button>
          </div>

          <XtreamConfig v-if="activeTab === 'xtream'" />
          <M3uConfig v-else-if="activeTab === 'm3u'" />
          <IptvOrgConfig v-else />
        </div>
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import Icon, { type IconName } from '../shared/Icon.vue'
import TheHeader from './components/TheHeader.vue'
import XtreamConfig from './components/XtreamConfig.vue'
import IptvOrgConfig from './components/IptvOrgConfig.vue'
import M3uConfig from './components/M3uConfig.vue'
import { useDecodedToken } from './composables/useDecodedToken'
import { useSourceCheck } from './composables/useSourceCheck'
import type { Provider } from './types/config'

const TABS: ReadonlyArray<{ id: Provider; label: string; icon: IconName }> = [
  { id: 'xtream', label: 'Xtream Codes', icon: 'server' },
  { id: 'm3u', label: 'M3U playlist', icon: 'file' },
  { id: 'iptv-org', label: 'IPTV-org', icon: 'globe' },
]

const { decodedConfig } = useDecodedToken()
const check = useSourceCheck()

// Reconfiguration opens the provider of the token; a fresh install opens the free source
const activeTab = ref<Provider>((decodedConfig?.provider as Provider) || 'iptv-org')

function selectTab(id: Provider) {
  if (id === activeTab.value) return
  activeTab.value = id
  check.reset()
}
</script>
