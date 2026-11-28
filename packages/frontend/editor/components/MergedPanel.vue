<template>
  <div class="panel-stack">
    <section class="cat" aria-labelledby="auto-title">
      <h3 id="auto-title" class="sub">Automatic merge</h3>
      <label class="check">
        <input v-model="profile.mergeVariants" type="checkbox" />
        <span class="check-box" aria-hidden="true"><svg width="10" height="10" viewBox="0 0 12 12"><path d="M2 6.5 5 9l5-6" fill="none" stroke="currentColor" stroke-width="2"/></svg></span>
        Merge channels of one group that differ only by quality (HD, HD+, UHD, 4K, FHD, Alter)
      </label>
      <fieldset class="labels" :disabled="!profile.mergeVariants">
        <legend class="field-label">Stream label for each marker</legend>
        <div v-for="t in VARIANT_TOKENS" :key="t" class="field">
          <label :for="`label-${t}`">{{ t === 'NONE' ? 'No marker' : t === 'ALT' ? 'Alter or +' : t }}</label>
          <input :id="`label-${t}`" type="text" maxlength="200" :placeholder="t === 'NONE' ? 'Default' : t"
            :value="profile.variantLabels[t] ?? ''" @change="setLabel(t, ($event.target as HTMLInputElement).value)" />
        </div>
      </fieldset>
      <div class="field">
        <label for="keep-separate">Never merge these provider channels, one per line</label>
        <textarea id="keep-separate" rows="3" :value="profile.keepSeparate.join('\n')" placeholder="Sportynet+"
          @change="setKeepSeparate(($event.target as HTMLTextAreaElement).value)"></textarea>
      </div>
    </section>

    <h3 class="sub">Channels merged by hand</h3>
    <p v-if="!merged.length" class="empty">
      None yet. In the Channels tab, tick the provider channels that are one channel and click Merge.
    </p>
    <ol class="cat-list">
      <li v-for="(rule, i) in merged" :key="i" class="cat">
        <div class="cat-head">
          <div class="field cat-name">
            <label :for="`m-name-${i}`">Name in Stremio</label>
            <input :id="`m-name-${i}`" v-model.trim="rule.name" type="text" maxlength="200" />
          </div>
          <div class="field cat-name">
            <label :for="`m-cat-${i}`">Category</label>
            <select :id="`m-cat-${i}`" :value="rule.category ?? ''" @change="setCategory(rule, ($event.target as HTMLSelectElement).value)">
              <option value="">From the first source's group</option>
              <option v-for="c in categoryNames" :key="c" :value="c">{{ c }}</option>
            </select>
          </div>
          <button type="button" class="btn" @click="split(rule)">Split</button>
        </div>
        <ol class="source-list">
          <li v-for="(s, j) in rule.sources" :key="s.match" class="source">
            <span class="source-name">{{ s.match }}</span>
            <label class="sr-only" :for="`m-label-${i}-${j}`">Stream label for {{ s.match }}</label>
            <input :id="`m-label-${i}-${j}`" type="text" maxlength="200" :placeholder="`Option ${j + 1}`" :value="s.label ?? ''"
              @change="setSourceLabel(s, ($event.target as HTMLInputElement).value)" />
            <div class="icon-row">
              <button type="button" class="icon-btn" :disabled="j === 0" :aria-label="`Move ${s.match} up`" @click="moveSource(rule, j, -1)"><Icon name="up" /></button>
              <button type="button" class="icon-btn" :disabled="j === rule.sources.length - 1" :aria-label="`Move ${s.match} down`" @click="moveSource(rule, j, 1)"><Icon name="down" /></button>
              <button type="button" class="icon-btn" :aria-label="`Remove ${s.match} from ${rule.name}`" @click="removeSource(rule, j)"><Icon name="remove" /></button>
            </div>
          </li>
        </ol>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Icon from './Icon.vue'
import { VARIANT_TOKENS, type ChannelRule, type ChannelSource, type Profile, type VariantToken } from '../api'

const props = defineProps<{ profile: Profile }>()

const merged = computed(() => props.profile.channels.filter(r => r.sources.length > 1))
const categoryNames = computed(() => props.profile.categories.map(c => c.name).filter(Boolean))

function setLabel(t: VariantToken, value: string) {
  if (value.trim()) props.profile.variantLabels[t] = value.trim()
  else delete props.profile.variantLabels[t]
}

function setKeepSeparate(value: string) {
  props.profile.keepSeparate = value.split('\n').map(v => v.trim()).filter(Boolean)
}

function setCategory(rule: ChannelRule, value: string) {
  if (value) rule.category = value
  else delete rule.category
}

function setSourceLabel(s: ChannelSource, value: string) {
  if (value.trim()) s.label = value.trim()
  else delete s.label
}

function moveSource(rule: ChannelRule, j: number, by: number) {
  const [item] = rule.sources.splice(j, 1)
  rule.sources.splice(j + by, 0, item)
}

/** One source left is a plain rename; none left removes the rule. */
function removeSource(rule: ChannelRule, j: number) {
  rule.sources.splice(j, 1)
  if (!rule.sources.length) split(rule)
}

function split(rule: ChannelRule) {
  const list = props.profile.channels
  list.splice(list.indexOf(rule), 1)
}
</script>
