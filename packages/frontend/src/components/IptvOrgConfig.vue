<template>
  <form class="config-form" autocomplete="off" novalidate @submit.prevent="handleSubmit">
    <div class="two">
      <div class="f">
        <label for="iptvCountry">Countries</label>
        <MultiSelect id="iptvCountry" v-model="selectedCountries" :items="allCountries"
          placeholder="All countries" placeholder-more="Add a country" :empty-text="listError ? 'No list' : 'Loading'" />
      </div>
      <div class="f">
        <label for="iptvCategory">Categories</label>
        <MultiSelect id="iptvCategory" v-model="selectedCategories" :items="allCategories"
          placeholder="All categories" placeholder-more="Add a category" :empty-text="listError ? 'No list' : 'Loading'" />
      </div>
    </div>
    <p v-if="listError" class="err-line">{{ listError }}</p>
    <div class="f">
      <label for="iptvCatalogName">Catalog name</label>
      <input type="text" id="iptvCatalogName" class="inp" v-model="catalogName" :placeholder="addonName">
    </div>
    <AdvancedPanel id="iptv-advanced" v-model:open="advancedOpen">
      <PosterShapeField id="iptvPosterShape" v-model="posterShape" />
    </AdvancedPanel>

    <CheckPanel submit-id="iptv-org-submit" @reset="resetForm" />
  </form>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import CheckPanel from './CheckPanel.vue'
import AdvancedPanel from './AdvancedPanel.vue'
import PosterShapeField from './PosterShapeField.vue'
import MultiSelect, { type SelectItem } from '../../shared/MultiSelect.vue'
import { loadIptvOrgOptions } from '../../shared/iptvOrg'
import { useDecodedToken } from '../composables/useDecodedToken'
import { useAddonInfo } from '../composables/useAddonInfo'
import { useSourceCheck } from '../composables/useSourceCheck'
import type { IptvOrgConfig, AddonConfig, PosterShape } from '../types/config'

const check = useSourceCheck()
const { info: addonInfo } = useAddonInfo()
const addonName = computed(() => addonInfo.value?.name ?? 'NexoTV')
const catalogName = ref('')
const posterShape = ref<PosterShape>('poster')
const advancedOpen = ref(false)
const listError = ref('')

const allCountries = ref<SelectItem[]>([])
const allCategories = ref<SelectItem[]>([])
const selectedCountries = ref<string[]>([])
const selectedCategories = ref<string[]>([])

onMounted(async () => {
  try {
    const options = await loadIptvOrgOptions()
    allCountries.value = options.countries
    allCategories.value = options.categories

    // Prefill on reconfigure
    const { decodedConfig } = useDecodedToken()
    if (decodedConfig && decodedConfig.provider === 'iptv-org') {
      const d = decodedConfig as IptvOrgConfig
      if (d.iptvOrgCountry) {
        const codes = d.iptvOrgCountry.split(',').map(c => c.trim().toUpperCase())
        selectedCountries.value = codes.filter(code => allCountries.value.some(c => c.value === code))
      }
      if (d.iptvOrgCategory) {
        const cats = d.iptvOrgCategory.split(',').map(c => c.trim().toLowerCase())
        selectedCategories.value = cats.filter(cat => allCategories.value.some(c => c.value === cat))
      }
      catalogName.value = decodedConfig.catalogName || ''
      posterShape.value = decodedConfig.posterShape === 'landscape' || decodedConfig.posterShape === 'square' ? decodedConfig.posterShape : 'poster'
      advancedOpen.value = posterShape.value !== 'poster'
    }
  } catch (err) {
    console.error('[IPTV-ORG] Failed to load countries/categories', err)
    listError.value = 'Cannot load the country and category lists from iptv-org. The install still works with all channels.'
  }
})

async function handleSubmit() {
  const country = selectedCountries.value.join(',') || null
  const category = selectedCategories.value.join(',') || null
  const config: AddonConfig = {
    provider: 'iptv-org',
    iptvOrgCountry: country,
    iptvOrgCategory: category,
    ...(catalogName.value.trim() ? { catalogName: catalogName.value.trim() } : {}),
    ...(posterShape.value !== 'poster' ? { posterShape: posterShape.value } : {}),
  }
  await check.run(config)
}

function resetForm() {
  selectedCountries.value = []
  selectedCategories.value = []
  catalogName.value = ''
  posterShape.value = 'poster'
  advancedOpen.value = false
  check.reset()
}
</script>
