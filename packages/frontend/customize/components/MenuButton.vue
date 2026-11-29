<template>
  <div ref="root" class="menu-wrap" @keydown.esc="close">
    <slot name="trigger" :open="open" :toggle="toggle" :id="menuId" />
    <div v-if="open" :id="menuId" class="menu" :class="align" role="menu" @click="close">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue'

withDefaults(defineProps<{ align?: 'left' | 'right' }>(), { align: 'right' })

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const menuId = `menu-${Math.random().toString(36).slice(2, 8)}`

function onDoc(e: Event) {
  if (root.value && !root.value.contains(e.target as Node)) close()
}

async function toggle() {
  open.value = !open.value
  if (open.value) {
    document.addEventListener('pointerdown', onDoc)
    await nextTick()
    root.value?.querySelector<HTMLElement>('.menu [role="menuitem"]')?.focus()
  } else {
    document.removeEventListener('pointerdown', onDoc)
  }
}

function close() {
  if (!open.value) return
  open.value = false
  document.removeEventListener('pointerdown', onDoc)
}

onBeforeUnmount(() => document.removeEventListener('pointerdown', onDoc))
</script>

<style>
.menu-wrap { position: relative; display: inline-flex; }
.menu { position: absolute; top: calc(100% + 4px); z-index: 10; min-width: 200px; background: var(--raised); border-radius: 10px; box-shadow: var(--lift-3); padding: 4px; display: flex; flex-direction: column; }
.menu.right { right: 0; }
.menu.left { left: 0; }
.menu [role="menuitem"] { display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 10px; border-radius: 6px; border: 0; background: none; color: var(--text); font: 14px var(--sans); text-align: left; cursor: pointer; white-space: nowrap; }
.menu [role="menuitem"]:hover, .menu [role="menuitem"]:focus-visible { background: var(--hover); color: var(--strong); }
.menu [role="menuitem"].danger { color: var(--red); }
@media (max-width: 760px) { .menu [role="menuitem"] { height: 44px; } }
</style>
