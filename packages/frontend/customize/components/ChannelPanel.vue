<template>
  <aside ref="root" class="sidepanel" :aria-labelledby="'cp-title'" @keydown.esc="emit('close')">
    <div class="dh">
      <h2 id="cp-title" class="ell">{{ channel.name }}</h2>
      <span class="gap"></span>
      <button type="button" class="btn quiet icon" aria-label="Close" @click="emit('close')"><Icon name="x" /></button>
    </div>
    <div class="db">
      <div class="poster">
        <span class="sq"><ChannelLogo :src="logo" :fallback="hidden ? 'eye' : 'layers'" /></span>
        <div class="two" style="flex:1">
          <div class="f">
            <label for="cp-name">Name</label>
            <input id="cp-name" v-model="nameDraft" class="inp" maxlength="200" :disabled="hidden" @change="commitName" @keydown.enter="commitName">
          </div>
          <div class="f">
            <label for="cp-cat">Catalog</label>
            <select id="cp-cat" class="inp" :value="catalogValue" @change="setCatalog(($event.target as HTMLSelectElement).value)">
              <option v-for="c in categories" :key="c.name" :value="`cat:${c.name}`">{{ c.name }}</option>
              <option value="other">Other channels</option>
              <option value="hidden">Hidden</option>
            </select>
          </div>
        </div>
      </div>
      <p v-if="nameError" class="err-line"><Icon name="x" />{{ nameError }}</p>

      <template v-if="!hidden">
        <div class="f">
          <span class="lbl" id="cp-guide-l">Guide</span>
          <div class="inp guide" role="group" aria-labelledby="cp-guide-l" aria-readonly="true">
            <span class="res2 ell" style="flex:1">
              <span v-if="channel.guide" class="strong ell">{{ channel.guide }}</span>
              <span v-else class="faint">No guide</span>
            </span>
          </div>
        </div>
        <div class="f">
          <label for="cp-logo">Logo URL</label>
          <input id="cp-logo" v-model="logoDraft" class="inp" type="url" placeholder="https://" :aria-invalid="!!logoError" aria-describedby="cp-logo-err"
            @change="commitLogo" @keydown.enter="commitLogo">
          <p v-if="logoError" id="cp-logo-err" class="err-line"><Icon name="x" />{{ logoError }}</p>
        </div>

        <div class="sec">
          <div class="h">
            <h3>Streams</h3>
            <button type="button" class="btn quiet" @click="emit('add-stream', channel)"><Icon name="plus" />Add stream</button>
          </div>
          <div class="streams" data-sort>
            <div class="srow hd"><span></span><span>Label</span><span>Channel</span><span>List</span><span></span></div>
            <template v-for="(s, i) in streams" :key="`${s.list}|${s.match}`">
              <div v-if="i === 0" class="sgl">Default</div>
              <div v-if="i === 1" class="sgl mid">Backups</div>
              <div class="srow" data-sort-item :class="sort.rowClass(i)">
                <button type="button" class="grip-btn" data-grip :aria-label="`Move ${s.match}. Use the up and down arrows.`"
                  @pointerdown="sort.onPointerDown($event, i)" @keydown="sort.onKeydown($event, i, streams.length)">
                  <Icon name="grip" class="grip" />
                </button>
                <input class="lab" :value="s.label" :aria-label="`Label for ${s.match}`" maxlength="200" placeholder="Label"
                  @change="setLabel(i, ($event.target as HTMLInputElement).value)">
                <span class="chl"><span class="ch ell" :title="s.match">{{ s.match }}</span><span class="ls ell">{{ s.list }}</span></span>
                <button type="button" class="x" :aria-label="`Remove ${s.match}`" :disabled="streams.length < 2"
                  :title="streams.length < 2 ? 'A channel keeps at least one stream' : undefined" @click="removeStream(i)">
                  <Icon name="x" />
                </button>
              </div>
            </template>
          </div>
        </div>
      </template>
      <div v-else class="check">
        <div class="kv"><span>List</span><span>{{ listName(hiddenList ?? '') }}</span></div>
      </div>
    </div>
    <div class="df">
      <button v-if="!hidden" type="button" class="btn" @click="hide">Hide channel</button>
      <button v-else type="button" class="btn" @click="show">Show channel</button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import Icon from '../../shared/Icon.vue'
import ChannelLogo from './ChannelLogo.vue'
import type { PreviewChannel } from '../api'
import { edit, listName, store } from '../store'
import { isHttpUrl, normalizeName } from '../lib'
import { ensureRule, hideNames, move, ruleFor, showNames, sourceNames } from '../profile'
import { useSortable } from '../sortable'

const props = defineProps<{ channel: PreviewChannel; hidden: boolean; hiddenList?: string }>()
const emit = defineEmits<{ close: []; renamed: [name: string]; 'add-stream': [channel: PreviewChannel] }>()

const root = ref<HTMLElement | null>(null)
const profile = computed(() => store.data.profile)
const categories = computed(() => profile.value.categories)
const rule = computed(() => (props.hidden ? undefined : ruleFor(profile.value, props.channel.name)))

const nameDraft = ref('')
const logoDraft = ref('')
const nameError = ref('')
const logoError = ref('')

watch(() => [props.channel.name, rule.value?.logo, props.channel.logo], () => {
  nameDraft.value = props.channel.name
  logoDraft.value = rule.value?.logo ?? props.channel.logo ?? ''
  nameError.value = ''
  logoError.value = ''
}, { immediate: true })

onMounted(() => root.value?.querySelector<HTMLElement>('#cp-name:not([disabled]), #cp-cat')?.focus({ preventScroll: true }))

const logo = computed(() => (props.hidden ? '' : rule.value?.logo ?? props.channel.logo ?? ''))

const catalogName = computed(() => {
  if (props.hidden) return ''
  if (rule.value?.category) return rule.value.category
  const key = normalizeName(props.channel.name)
  return store.preview?.catalogs.find(c => c.channels.some(x => normalizeName(x.name) === key))?.name ?? ''
})

const catalogValue = computed(() => {
  if (props.hidden) return 'hidden'
  return categories.value.some(c => c.name === catalogName.value) ? `cat:${catalogName.value}` : 'other'
})

/** The streams of the channel, in order: the rule's sources, or the preview's when no rule exists yet. */
const streams = computed(() => {
  const listFor = (match: string) => {
    const hits = props.channel.streams.filter(s => normalizeName(s.channel) === normalizeName(match))
    return [...new Set(hits.map(h => listName(h.list)).filter(Boolean))].join(', ')
  }
  if (rule.value) return rule.value.sources.map(s => ({ match: s.match, label: s.label ?? '', list: s.list ? listName(s.list) : listFor(s.match) }))
  const seen = new Set<string>()
  return props.channel.streams
    .filter(s => { const k = normalizeName(s.channel); if (seen.has(k)) return false; seen.add(k); return true })
    .map(s => ({ match: s.channel, label: s.label, list: listFor(s.channel) }))
})

function withRule(fn: (r: ReturnType<typeof ensureRule>) => void) {
  const cat = catalogValue.value.startsWith('cat:') ? catalogValue.value.slice(4) : undefined
  edit(d => fn(ensureRule(d.profile, props.channel, cat)))
}

function commitName() {
  const next = nameDraft.value.trim()
  if (!next || next === props.channel.name) { nameDraft.value = props.channel.name; nameError.value = ''; return }
  const clash = ruleFor(profile.value, next)
  if (clash && clash !== rule.value) { nameError.value = `A channel named ${next} exists.`; return }
  nameError.value = ''
  withRule(r => { r.name = next })
  emit('renamed', next)
}

function commitLogo() {
  const v = logoDraft.value.trim()
  if (v && !isHttpUrl(v)) { logoError.value = 'Enter a URL that starts with http:// or https://.'; return }
  logoError.value = ''
  if ((rule.value?.logo ?? '') === v) return
  withRule(r => { if (v) r.logo = v; else delete r.logo })
}

function setCatalog(v: string) {
  if (v === catalogValue.value) return
  if (props.hidden) {
    edit(d => {
      showNames(d.profile, [props.channel.name])
      if (v.startsWith('cat:')) {
        const r = ruleFor(d.profile, props.channel.name) ?? ensureRule(d.profile, props.channel)
        r.category = v.slice(4)
      }
    })
    emit('close')
    return
  }
  if (v === 'hidden') { hide(); return }
  withRule(r => {
    if (v.startsWith('cat:')) r.category = v.slice(4)
    else delete r.category
  })
}

function setLabel(i: number, value: string) {
  const v = value.trim()
  if ((streams.value[i]?.label ?? '') === v) return
  withRule(r => {
    const s = r.sources[i]
    if (!s) return
    if (v) s.label = v
    else delete s.label
  })
}

function removeStream(i: number) {
  if (streams.value.length < 2) return
  withRule(r => { r.sources.splice(i, 1) })
}

const sort = useSortable((from, to) => withRule(r => move(r.sources, from, to)))

function hide() {
  const names = sourceNames(profile.value, props.channel)
  edit(d => hideNames(d.profile, names))
  emit('close')
}

function show() {
  edit(d => showNames(d.profile, [props.channel.name]))
  emit('close')
}
</script>

<style scoped>
.sidepanel { width: 412px; flex-shrink: 0; border-left: 1px solid var(--line); background: var(--surface); display: flex; flex-direction: column; position: sticky; top: 56px; height: calc(100vh - 56px); }
.dh { display: flex; align-items: center; gap: 12px; padding: 14px 16px 14px 20px; border-bottom: 1px solid var(--line); min-height: 62px; }
.db { flex: 1; overflow: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 16px; }
.df { display: flex; align-items: center; gap: 10px; padding: 14px 20px; border-top: 1px solid var(--line); }
.poster { display: flex; gap: 16px; align-items: flex-end; }
.sq { width: 61px; height: 61px; border-radius: 10px; background: #1a1a1a; border: 1px solid var(--line); display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: var(--muted); overflow: hidden; }
.sq img { width: 40px; height: 40px; object-fit: contain; }
.guide { height: auto; min-height: 44px; padding: 6px 11px; color: var(--strong); }
.res2 { display: flex; flex-direction: column; line-height: 1.3; }
.sec { display: flex; flex-direction: column; gap: 10px; }
.sec .h { display: flex; align-items: center; justify-content: space-between; }
.streams { border: 1px solid var(--line); border-radius: 10px; background: var(--bg); }
.srow { display: grid; grid-template-columns: 16px 96px minmax(0, 1fr) 80px 28px; gap: 10px; align-items: center; padding: 6px 8px 6px 10px; border-bottom: 1px solid var(--line); min-height: 46px; }
.srow:last-child { border-bottom: 0; }
.srow.hd { min-height: 34px; padding-top: 0; padding-bottom: 0; font-size: 13px; color: var(--faint); }
.srow .lab { height: 32px; border: 1px solid var(--border); border-radius: 7px; padding: 0 9px; background: var(--surface); color: var(--strong); font: 14px var(--sans); min-width: 0; width: 100%; outline: none; }
.srow .lab:focus { border-color: #737373; box-shadow: 0 0 0 3px rgba(255, 255, 255, .08); }
.srow .lab::placeholder { color: var(--faint); }
.srow .ch { color: var(--strong); }
.srow .ls { color: var(--muted); }
.srow .chl { display: contents; }
.srow .x { color: var(--faint); display: flex; justify-content: center; align-items: center; background: none; border: 0; padding: 0; height: 28px; border-radius: 6px; cursor: pointer; }
.srow .x:hover { color: var(--strong); background: var(--hover); }
.srow .x:disabled { opacity: .35; cursor: default; }
.sgl { display: flex; align-items: center; min-height: 28px; padding: 0 12px; font-size: 13px; color: var(--faint); border-bottom: 1px solid var(--line); }
.sgl.mid { border-top: 1px solid var(--line); }
.grip-btn { width: 16px; height: 28px; display: inline-flex; align-items: center; justify-content: center; background: none; border: 0; padding: 0; cursor: grab; touch-action: none; color: inherit; }
.dragging { opacity: .5; }
.drop-before { box-shadow: inset 0 2px 0 #a3a3a3; }
.drop-after { box-shadow: inset 0 -2px 0 #a3a3a3; }
@media (max-width: 760px) {
  .sidepanel { position: fixed; inset: 0; width: auto; height: auto; border-radius: 0; z-index: 15; border-left: 0; background: var(--raised); }
  .poster { align-items: center; }
  .srow { grid-template-columns: 16px 92px minmax(0, 1fr) 36px; grid-template-areas: "g lab ch x"; column-gap: 10px; padding: 8px 4px 8px 10px; }
  .srow .grip-btn { grid-area: g; height: 44px; }
  .srow .lab { grid-area: lab; }
  .srow .x { grid-area: x; height: 44px; }
  .srow .chl { grid-area: ch; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .srow.hd { display: none; }
}
</style>
