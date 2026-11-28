<template>
  <div class="panel-stack">
    <p v-if="!profile.categories.length" class="empty">
      No categories yet. Add one to put its channels first in Stremio, in the order of this list.
    </p>

    <ol class="cat-list">
      <li v-for="(cat, i) in profile.categories" :key="i" class="cat">
        <div class="cat-head">
          <div class="field cat-name">
            <label :for="`cat-${i}`">Category {{ i + 1 }}</label>
            <input :id="`cat-${i}`" v-model.trim="cat.name" type="text" maxlength="200" placeholder="Sports" />
          </div>
          <div class="icon-row">
            <button type="button" class="icon-btn" :disabled="i === 0" aria-label="Move up" @click="move(i, -1)"><Icon name="up" /></button>
            <button type="button" class="icon-btn" :disabled="i === profile.categories.length - 1" aria-label="Move down" @click="move(i, 1)"><Icon name="down" /></button>
            <button type="button" class="icon-btn" aria-label="Remove category" @click="profile.categories.splice(i, 1)"><Icon name="remove" /></button>
          </div>
        </div>
        <fieldset class="group-pick">
          <legend class="field-label">Provider groups</legend>
          <p v-if="!groups.length" class="hint">Load an install to pick its groups.</p>
          <label v-for="g in groups" :key="g.name" class="pick" :class="{ taken: takenBy(g.name) !== null && takenBy(g.name) !== i }">
            <input type="checkbox" :checked="cat.groups.includes(g.name)" @change="toggle(cat.groups, g.name)" />
            <span class="pick-name">{{ g.name }}</span>
            <span class="pick-count">{{ g.channels }}</span>
          </label>
        </fieldset>
      </li>
    </ol>

    <div class="row-actions">
      <button type="button" class="btn" @click="add"><Icon name="plus" /> Add category</button>
    </div>

    <div class="field">
      <span id="other-label" class="field-label">Groups no category takes</span>
      <div class="segmented narrow" role="radiogroup" aria-labelledby="other-label">
        <button type="button" role="radio" class="seg" :class="{ active: profile.otherGroups === 'keep' }"
          :aria-checked="profile.otherGroups === 'keep'" @click="profile.otherGroups = 'keep'">Show after the categories</button>
        <button type="button" role="radio" class="seg" :class="{ active: profile.otherGroups === 'hide' }"
          :aria-checked="profile.otherGroups === 'hide'" @click="profile.otherGroups = 'hide'">Hide</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import Icon from './Icon.vue'
import type { Profile, SourceGroup } from '../api'

const props = defineProps<{ profile: Profile; groups: SourceGroup[] }>()

function add() {
  props.profile.categories.push({ name: '', groups: [] })
}

function move(i: number, by: number) {
  const list = props.profile.categories
  const [item] = list.splice(i, 1)
  list.splice(i + by, 0, item)
}

function toggle(list: string[], name: string) {
  const at = list.indexOf(name)
  if (at >= 0) list.splice(at, 1)
  else list.push(name)
}

/** Index of the category that already takes a group; the first one wins on the server. */
function takenBy(group: string): number | null {
  const i = props.profile.categories.findIndex(c => c.groups.includes(group))
  return i >= 0 ? i : null
}
</script>
