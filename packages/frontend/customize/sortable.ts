import { ref } from 'vue'

/**
 * Drag to reorder with pointer events, so mouse, pen and touch work the same.
 * The grip is a button: ArrowUp and ArrowDown move the item for keyboard users.
 */
export function useSortable(onMove: (from: number, to: number) => void) {
  const dragIndex = ref(-1)
  const overIndex = ref(-1)
  let items: HTMLElement[] = []

  function itemsOf(grip: HTMLElement): HTMLElement[] {
    const container = grip.closest('[data-sort]')
    return container ? Array.from(container.querySelectorAll<HTMLElement>(':scope [data-sort-item]')) : []
  }

  function onPointerDown(e: PointerEvent, index: number) {
    if (e.button !== 0) return
    const grip = e.currentTarget as HTMLElement
    items = itemsOf(grip)
    if (items.length < 2) return
    e.preventDefault()
    grip.setPointerCapture(e.pointerId)
    dragIndex.value = index
    overIndex.value = index

    const move = (ev: PointerEvent) => {
      let target = items.length - 1
      for (let i = 0; i < items.length; i++) {
        const r = items[i].getBoundingClientRect()
        if (ev.clientY < r.top + r.height / 2) { target = i; break }
      }
      // Moving down: the slot below the pointer is the one before it
      if (target > dragIndex.value) {
        const r = items[target].getBoundingClientRect()
        if (ev.clientY < r.top + r.height / 2) target = Math.max(dragIndex.value, target - 1)
      }
      overIndex.value = target
    }
    const up = () => {
      grip.removeEventListener('pointermove', move)
      grip.removeEventListener('pointerup', up)
      grip.removeEventListener('pointercancel', up)
      const from = dragIndex.value
      const to = overIndex.value
      dragIndex.value = -1
      overIndex.value = -1
      if (from >= 0 && to >= 0 && from !== to) onMove(from, to)
    }
    grip.addEventListener('pointermove', move)
    grip.addEventListener('pointerup', up)
    grip.addEventListener('pointercancel', up)
  }

  function onKeydown(e: KeyboardEvent, index: number, length: number) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const to = e.key === 'ArrowUp' ? index - 1 : index + 1
    if (to < 0 || to >= length) return
    onMove(index, to)
    const container = (e.currentTarget as HTMLElement).closest('[data-sort]')
    requestAnimationFrame(() => {
      const list = container ? Array.from(container.querySelectorAll<HTMLElement>(':scope [data-sort-item]')) : []
      list[to]?.querySelector<HTMLElement>('[data-grip]')?.focus()
    })
  }

  function rowClass(index: number) {
    if (dragIndex.value < 0) return ''
    if (index === dragIndex.value) return 'dragging'
    if (index === overIndex.value) return index < dragIndex.value ? 'drop-before' : 'drop-after'
    return ''
  }

  return { dragIndex, overIndex, onPointerDown, onKeydown, rowClass }
}
