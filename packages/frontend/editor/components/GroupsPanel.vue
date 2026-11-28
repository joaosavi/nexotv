<template>
  <div class="panel-stack">
    <p v-if="!groups.length" class="empty">Load an install to list its groups.</p>
    <fieldset v-else class="group-pick wide">
      <legend class="field-label">Hide these provider groups and all their channels</legend>
      <label v-for="g in groups" :key="g.name" class="pick">
        <input type="checkbox" :checked="hidden(g.name)" @change="toggle(g.name)" />
        <span class="pick-name">{{ g.name }}</span>
        <span class="pick-count">{{ g.channels }}</span>
      </label>
    </fieldset>
    <p v-if="profile.hideChannels.length" class="hint">
      Hidden channels {{ profile.hideChannels.length }}. Unhide them in the Channels tab.
    </p>
  </div>
</template>

<script setup lang="ts">
import { normalizeName, type Profile, type SourceGroup } from '../api'

const props = defineProps<{ profile: Profile; groups: SourceGroup[] }>()

function hidden(name: string) {
  const key = normalizeName(name)
  return props.profile.hideGroups.some(g => normalizeName(g) === key)
}

function toggle(name: string) {
  const key = normalizeName(name)
  const at = props.profile.hideGroups.findIndex(g => normalizeName(g) === key)
  if (at >= 0) props.profile.hideGroups.splice(at, 1)
  else props.profile.hideGroups.push(name)
}
</script>
