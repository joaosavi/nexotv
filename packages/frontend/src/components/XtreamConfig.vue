<template>
  <form class="config-form" autocomplete="off" novalidate @submit.prevent="handleSubmit">
    <div class="f">
      <label for="xtreamUrl">Server URL</label>
      <input type="url" id="xtreamUrl" class="inp" v-model="form.xtreamUrl" placeholder="http://panel.example.com:8080"
        :aria-invalid="!!errors.xtreamUrl" aria-describedby="xtreamUrl-error" @input="delete errors.xtreamUrl">
      <p v-if="errors.xtreamUrl" id="xtreamUrl-error" class="err-line">{{ errors.xtreamUrl }}</p>
    </div>
    <div class="two">
      <div class="f">
        <label for="xtreamUsername">Username</label>
        <input type="text" id="xtreamUsername" class="inp" v-model="form.xtreamUsername" autocapitalize="off" spellcheck="false"
          :aria-invalid="!!errors.xtreamUsername" aria-describedby="xtreamUsername-error" @input="delete errors.xtreamUsername">
        <p v-if="errors.xtreamUsername" id="xtreamUsername-error" class="err-line">{{ errors.xtreamUsername }}</p>
      </div>
      <div class="f">
        <label for="xtreamPassword">Password</label>
        <div class="inp" :class="{ bad: !!errors.xtreamPassword }">
          <input :type="showPwd ? 'text' : 'password'" id="xtreamPassword" v-model="form.xtreamPassword"
            autocomplete="new-password" :aria-invalid="!!errors.xtreamPassword" aria-describedby="xtreamPassword-error"
            @input="delete errors.xtreamPassword">
          <button type="button" class="input-action" :aria-pressed="showPwd" @click="showPwd = !showPwd">{{ showPwd ? 'Hide' : 'Show' }}</button>
        </div>
        <p v-if="errors.xtreamPassword" id="xtreamPassword-error" class="err-line">{{ errors.xtreamPassword }}</p>
      </div>
    </div>
    <div class="f">
      <label for="catalogName">Catalog name</label>
      <input type="text" id="catalogName" class="inp" v-model="form.catalogName" :placeholder="addonName">
    </div>

    <AdvancedPanel id="xtream-guide" label="Guide options" v-model:open="advancedOpen">
      <CheckBox id="enableEpg" v-model="form.enableEpg">Load the program guide</CheckBox>
      <div class="two">
        <div class="f">
          <label for="epgOffsetHours">Guide time offset (hours)</label>
          <input type="number" step="0.25" min="-48" max="48" id="epgOffsetHours" class="inp" v-model.number="form.epgOffsetHours"
            :disabled="!form.enableEpg" :aria-invalid="!!errors.epgOffsetHours" aria-describedby="epgOffsetHours-error"
            @input="delete errors.epgOffsetHours">
          <p v-if="errors.epgOffsetHours" id="epgOffsetHours-error" class="err-line">{{ errors.epgOffsetHours }}</p>
        </div>
        <div class="f">
          <label for="customEpgUrl">Custom guide URL</label>
          <input type="url" id="customEpgUrl" class="inp" v-model="form.customEpgUrl" placeholder="Use the panel's XMLTV"
            :disabled="!form.enableEpg" :aria-invalid="!!errors.customEpgUrl" aria-describedby="customEpgUrl-error"
            @input="delete errors.customEpgUrl">
          <p v-if="errors.customEpgUrl" id="customEpgUrl-error" class="err-line">{{ errors.customEpgUrl }}</p>
        </div>
      </div>
    </AdvancedPanel>

    <AdvancedPanel id="xtream-more" v-model:open="moreOpen">
      <div class="f">
        <span class="lbl" id="xtreamOutput-label">Stream format</span>
        <div class="seg" role="radiogroup" aria-labelledby="xtreamOutput-label">
          <button v-for="o in OUTPUTS" :key="o.value" type="button" role="radio"
            :class="{ on: form.xtreamOutput === o.value }" :aria-checked="form.xtreamOutput === o.value"
            @click="form.xtreamOutput = o.value">{{ o.label }}</button>
        </div>
      </div>
      <PosterShapeField id="xtreamPosterShape" v-model="form.posterShape" />
      <CheckBox id="reformatLogos" v-model="form.reformatLogos">Reformat channel logos</CheckBox>
    </AdvancedPanel>

    <CheckPanel @reset="resetForm" />
  </form>
</template>

<script setup lang="ts">
import { reactive, ref, computed, onMounted } from 'vue'
import CheckPanel from './CheckPanel.vue'
import CheckBox from './CheckBox.vue'
import AdvancedPanel from './AdvancedPanel.vue'
import PosterShapeField from './PosterShapeField.vue'
import { useDecodedToken } from '../composables/useDecodedToken'
import { useAddonInfo } from '../composables/useAddonInfo'
import { useSourceCheck } from '../composables/useSourceCheck'
import { useFieldErrors, isHttpUrl } from '../composables/useFieldErrors'
import type { XtreamConfig, AddonConfig, PosterShape } from '../types/config'

type FieldId = 'xtreamUrl' | 'xtreamUsername' | 'xtreamPassword' | 'epgOffsetHours' | 'customEpgUrl'
const FIELD_ORDER: readonly FieldId[] = ['xtreamUrl', 'xtreamUsername', 'xtreamPassword', 'epgOffsetHours', 'customEpgUrl']
const ADVANCED_FIELDS: readonly FieldId[] = ['epgOffsetHours', 'customEpgUrl']
const MASKED = '********'

const check = useSourceCheck()
const { info: addonInfo } = useAddonInfo()
const addonName = computed(() => addonInfo.value?.name ?? 'NexoTV')
const { errors, clear, set, has, focusFirst, applyResult } = useFieldErrors<FieldId>()

const showPwd = ref(false)
const advancedOpen = ref(false)
const moreOpen = ref(false)
let originalPassword = ''
// Some panels serve HLS playlists whose segments fail while MPEG-TS plays
const OUTPUTS = [
  { value: 'm3u8', label: 'HLS (.m3u8)' },
  { value: 'ts', label: 'MPEG-TS (.ts)' },
] as const

const defaults = () => ({
  xtreamUrl: '',
  xtreamUsername: '',
  xtreamPassword: '',
  enableEpg: true,
  customEpgUrl: '',
  epgOffsetHours: 0,
  reformatLogos: false,
  catalogName: '',
  posterShape: 'poster' as PosterShape,
  xtreamOutput: 'm3u8' as 'm3u8' | 'ts',
})
const form = reactive(defaults())


onMounted(() => {
  const { decodedConfig } = useDecodedToken()
  if (!decodedConfig || decodedConfig.provider !== 'xtream') return
  const d = decodedConfig as XtreamConfig
  form.xtreamUrl = d.xtreamUrl || ''
  form.xtreamUsername = d.xtreamUsername || ''
  if (d.xtreamPassword) {
    form.xtreamPassword = MASKED
    originalPassword = d.xtreamPassword
  }
  form.enableEpg = !!d.enableEpg
  form.customEpgUrl = d.epgUrl || ''
  form.epgOffsetHours = d.epgOffsetHours ?? 0
  form.reformatLogos = !!d.reformatLogos
  form.catalogName = decodedConfig.catalogName || ''
  form.posterShape = decodedConfig.posterShape === 'landscape' || decodedConfig.posterShape === 'square' ? decodedConfig.posterShape : 'poster'
  advancedOpen.value = !!(d.epgUrl || d.epgOffsetHours)
  form.xtreamOutput = d.xtreamOutput === 'ts' ? 'ts' : 'm3u8'
  moreOpen.value = !!(d.reformatLogos || form.posterShape !== 'poster' || form.xtreamOutput !== 'm3u8')
})

function normalizeUrl(raw: string) {
  const s = raw.trim()
  return s.endsWith('/') ? s.slice(0, -1) : s
}

function uuid() {
  return crypto?.randomUUID?.() ?? 'id-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

function validate() {
  clear()
  const baseUrl = normalizeUrl(form.xtreamUrl)
  if (!baseUrl) set('xtreamUrl', 'Enter the server URL.')
  else if (!isHttpUrl(baseUrl)) set('xtreamUrl', 'Enter a URL that starts with http:// or https://.')
  if (!form.xtreamUsername.trim()) set('xtreamUsername', 'Enter the username.')
  if (!form.xtreamPassword) set('xtreamPassword', 'Enter the password.')
  if (form.enableEpg) {
    const offset = form.epgOffsetHours
    if (typeof offset !== 'number' || !isFinite(offset) || Math.abs(offset) > 48) {
      set('epgOffsetHours', 'Enter a number of hours from -48 to 48.')
    }
    const custom = form.customEpgUrl.trim()
    if (custom && !isHttpUrl(custom)) set('customEpgUrl', 'Enter a URL that starts with http:// or https://.')
  }
}

function openAdvancedIfNeeded() {
  if (ADVANCED_FIELDS.some(f => errors[f])) advancedOpen.value = true
}

async function handleSubmit() {
  validate()
  if (has()) {
    openAdvancedIfNeeded()
    await focusFirst(FIELD_ORDER)
    return
  }

  let password = form.xtreamPassword
  if (password === MASKED && originalPassword) password = originalPassword
  const customEpg = form.enableEpg ? form.customEpgUrl.trim() : ''
  const offset = form.epgOffsetHours || 0

  const config: AddonConfig = {
    provider: 'xtream',
    xtreamUrl: normalizeUrl(form.xtreamUrl),
    xtreamUsername: form.xtreamUsername.trim(),
    xtreamPassword: password,
    enableEpg: form.enableEpg,
    reformatLogos: form.reformatLogos,
    ...(customEpg ? { epgUrl: customEpg } : {}),
    ...(form.enableEpg && offset !== 0 ? { epgOffsetHours: offset } : {}),
    instanceId: uuid(),
    ...(form.catalogName.trim() ? { catalogName: form.catalogName.trim() } : {}),
    ...(form.posterShape !== 'poster' ? { posterShape: form.posterShape } : {}),
    ...(form.xtreamOutput === 'ts' ? { xtreamOutput: 'ts' as const } : {}),
  }

  const result = await check.run(config)
  const fields = applyResult(result, f => (f === 'epgUrl' ? 'customEpgUrl' : FIELD_ORDER.find(id => id === f)))
  openAdvancedIfNeeded()
  if (fields.length && !result?.ok) await focusFirst(FIELD_ORDER)
}

function resetForm() {
  Object.assign(form, defaults())
  originalPassword = ''
  showPwd.value = false
  advancedOpen.value = false
  moreOpen.value = false
  clear()
  check.reset()
}
</script>
