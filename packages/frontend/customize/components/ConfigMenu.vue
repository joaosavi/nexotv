<template>
  <button type="button" role="menuitem" @click="switchConfig"><Icon name="key" />Open another configuration</button>
  <a role="menuitem" href="#/create" @click.prevent="leave('create')"><Icon name="plus" />New configuration</a>
  <a role="menuitem" href="/configure"><Icon name="zap" />Lite</a>
</template>

<script setup lang="ts">
import Icon from '../../shared/Icon.vue'
import { session } from '../api'
import { go } from '../router'
import { dirty, reset } from '../store'

function confirmLeave(): boolean {
  return !dirty.value || window.confirm('Leave without saving? Your unsaved changes are lost.')
}

function leave(to: 'entry' | 'create') {
  if (!confirmLeave()) return
  session.clear()
  reset()
  go(to)
}

function switchConfig() {
  leave('entry')
}
</script>
