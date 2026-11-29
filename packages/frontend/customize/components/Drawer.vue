<template>
  <Teleport to="body">
    <Transition name="drawer">
      <div v-if="open" class="drawer-layer" @keydown.esc.stop="emit('close')">
        <div class="scrim" @click="emit('close')"></div>
        <aside ref="panel" class="drawer" tabindex="-1" role="dialog" aria-modal="true" :aria-labelledby="titleId">
          <div class="dh">
            <h2 :id="titleId" class="ell">{{ title }}</h2>
            <span class="gap"></span>
            <button type="button" class="btn quiet icon" aria-label="Close" @click="emit('close')"><Icon name="x" /></button>
          </div>
          <slot name="top" />
          <div v-if="!bare" class="db"><slot /></div>
          <slot v-else />
          <div v-if="$slots.footer" class="df"><slot name="footer" /></div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import Icon from '../../shared/Icon.vue'

const props = defineProps<{ open: boolean; title: string; bare?: boolean }>()
const emit = defineEmits<{ close: [] }>()

let seq = 0
const titleId = `drawer-${Math.random().toString(36).slice(2, 8)}-${seq++}`
const panel = ref<HTMLElement | null>(null)
let returnFocus: HTMLElement | null = null

const FOCUSABLE = 'a[href], button, input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])'

/** Tab and Shift+Tab cycle inside the open drawer: the page behind it is inert for the keyboard. */
function trapTab(e: KeyboardEvent) {
  if (e.key !== 'Tab') return
  const root = panel.value
  if (!root) return
  const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter(el => !(el as HTMLButtonElement).disabled && el.tabIndex >= 0 && el.getClientRects().length > 0
      && !(el instanceof HTMLInputElement && el.type === 'radio' && !el.checked))
  if (!items.length) { e.preventDefault(); root.focus(); return }
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement as HTMLElement | null
  const inside = !!active && root.contains(active)
  if (e.shiftKey && (!inside || active === first || active === root)) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && (!inside || active === last)) { e.preventDefault(); first.focus() }
}

watch(() => props.open, async open => {
  if (open) {
    returnFocus = document.activeElement as HTMLElement | null
    // A menu item that opens the drawer is gone once the menu closes: focus goes back to the menu's trigger
    const menu = returnFocus?.closest<HTMLElement>('[role="menu"]')
    if (menu?.id) returnFocus = document.querySelector<HTMLElement>(`[aria-controls="${menu.id}"]`) ?? returnFocus
    document.addEventListener('keydown', trapTab)
    document.documentElement.style.overflow = 'hidden'
    await nextTick()
    const first = panel.value?.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea')
    ;(first ?? panel.value)?.focus()
  } else {
    document.removeEventListener('keydown', trapTab)
    document.documentElement.style.overflow = ''
    returnFocus?.focus?.()
  }
}, { immediate: true })

onBeforeUnmount(() => document.removeEventListener('keydown', trapTab))
</script>

<style>
.drawer-layer { position: fixed; inset: 0; z-index: 20; }
.scrim { position: fixed; inset: 0; background: rgba(0, 0, 0, .5); }
.drawer:focus { outline: none; }
.drawer { position: fixed; top: 8px; right: 8px; bottom: 8px; width: 440px; max-width: calc(100vw - 16px); background: var(--raised); border-radius: 14px; box-shadow: var(--lift-3); display: flex; flex-direction: column; }
.dh { display: flex; align-items: center; gap: 12px; padding: 14px 16px 14px 20px; border-bottom: 1px solid var(--line); min-height: 62px; }
.db { flex: 1; overflow: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 16px; }
.df { display: flex; align-items: center; gap: 10px; padding: 14px 20px; border-top: 1px solid var(--line); }
.drawer-enter-active, .drawer-leave-active { transition: opacity .18s; }
.drawer-enter-active .drawer, .drawer-leave-active .drawer { transition: transform .2s ease-out; }
.drawer-enter-from, .drawer-leave-to { opacity: 0; }
.drawer-enter-from .drawer, .drawer-leave-to .drawer { transform: translateX(24px); }
@media (max-width: 760px) {
  .drawer { inset: 0; width: auto; max-width: none; border-radius: 0; }
  .dh, .df { padding-left: 20px; padding-right: 20px; }
}
</style>
