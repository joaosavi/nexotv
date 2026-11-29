import { computed, reactive, watch } from 'vue'
import {
  api, ApiError, emptyProfile,
  type ChannelsResponse, type ConfigData, type GuideCheck, type ListCheck, type ListConfig, type Preview, type SavedConfig,
} from './api'
import { clone } from './lib'

type Phase = 'idle' | 'loading' | 'ready' | 'error'

interface CheckEntry<T> { state: 'loading' | 'done' | 'error'; result?: T; error?: string }

/**
 * The open configuration. Every edit changes a local draft of ConfigData; the
 * Customize view is what POST /preview computes for that draft, and Save sends it.
 */
export const store = reactive({
  phase: 'idle' as Phase,
  loadError: '',
  saved: null as SavedConfig | null,
  savedJson: '',
  name: '',
  data: normalize(undefined),
  changes: 0,
  saving: false,
  saveErrors: [] as string[],
  justSaved: false,

  preview: null as Preview | null,
  previewState: 'idle' as 'idle' | 'loading' | 'done' | 'error',
  previewError: '',

  channels: null as ChannelsResponse | null,
  channelsKey: '',
  channelsState: 'idle' as 'idle' | 'loading' | 'done' | 'error',
  channelsError: '',

  listChecks: {} as Record<string, CheckEntry<ListCheck>>,
  guideChecks: {} as Record<string, CheckEntry<GuideCheck>>,
})

function normalize(data: Partial<ConfigData> | undefined): ConfigData {
  const profile = { ...emptyProfile(), ...(data?.profile ?? {}) }
  return {
    ...(data ?? {}),
    lists: Array.isArray(data?.lists) ? data!.lists : [],
    guides: Array.isArray(data?.guides) ? data!.guides : [],
    profile,
  } as ConfigData
}

const draftJson = () => JSON.stringify({ name: store.name, data: store.data })

export const dirty = computed(() => store.phase === 'ready' && draftJson() !== store.savedJson)
export const unsavedCount = computed(() => (dirty.value ? Math.max(store.changes, 1) : 0))

export async function load() {
  store.phase = 'loading'
  store.loadError = ''
  try {
    const cfg = await api.getConfig()
    adoptSaved(cfg)
    store.phase = 'ready'
    schedulePreview(0)
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return
    store.loadError = (err as Error).message
    store.phase = 'error'
  }
}

function adoptSaved(cfg: SavedConfig) {
  store.saved = cfg
  store.name = cfg.name
  // The draft is a copy: edits must never reach the saved snapshot that Discard restores
  store.data = normalize(clone(cfg.data))
  store.savedJson = draftJson()
  store.changes = 0
  store.saveErrors = []
}

export function reset() {
  store.phase = 'idle'
  store.saved = null
  store.savedJson = ''
  store.name = ''
  store.data = normalize(undefined)
  store.changes = 0
  store.preview = null
  store.previewState = 'idle'
  store.channels = null
  store.channelsKey = ''
  store.channelsState = 'idle'
  store.listChecks = {}
  store.guideChecks = {}
}

/** Applies one user edit to the draft. */
export function edit(fn: (data: ConfigData) => void) {
  fn(store.data)
  store.changes++
  store.justSaved = false
  store.saveErrors = []
}

/** Replaces the whole draft (an import), counted as one edit. */
export function replaceData(next: ConfigData) {
  store.data = normalize(clone(next))
  store.changes++
  store.saveErrors = []
}

export function discard() {
  if (!store.saved) return
  adoptSaved(store.saved)
}

export async function save() {
  if (!store.saved || store.saving) return
  store.saving = true
  store.saveErrors = []
  try {
    const res = await api.saveConfig(store.name, store.data)
    const saved: SavedConfig = { ...store.saved, name: store.name, data: clone(store.data), updatedAt: res.updatedAt }
    adoptSaved(saved)
    store.justSaved = true
  } catch (err) {
    const e = err as ApiError
    store.saveErrors = e.errors?.length ? e.errors : [e.message]
  } finally {
    store.saving = false
  }
}

// ---------- Preview ----------

let previewTimer: ReturnType<typeof setTimeout> | null = null
let previewAbort: AbortController | null = null

export function schedulePreview(delay = 350) {
  if (previewTimer) clearTimeout(previewTimer)
  previewTimer = setTimeout(runPreview, delay)
}

async function runPreview() {
  previewAbort?.abort()
  const ctrl = new AbortController()
  previewAbort = ctrl
  store.previewState = 'loading'
  store.previewError = ''
  try {
    const res = await api.preview(store.data, ctrl.signal)
    if (ctrl.signal.aborted) return
    store.preview = res
    store.previewState = 'done'
  } catch (err) {
    if ((err as Error).name === 'AbortError') return
    store.previewError = (err as Error).message
    store.previewState = 'error'
  }
}

watch(() => JSON.stringify(store.data), () => {
  if (store.phase === 'ready') schedulePreview()
})

// ---------- Provider channels (the pickers) ----------

export async function loadChannels(force = false) {
  const key = JSON.stringify(store.data.lists)
  if (!force && store.channelsKey === key && store.channelsState === 'done') return
  store.channelsState = 'loading'
  store.channelsError = ''
  store.channelsKey = key
  try {
    const res = await api.channels(store.data)
    if (store.channelsKey !== key) return
    store.channels = res
    store.channelsState = 'done'
  } catch (err) {
    if (store.channelsKey !== key) return
    store.channelsError = (err as Error).message
    store.channelsState = 'error'
  }
}

// ---------- List and guide checks ----------

/** The check depends on how the list is fetched, not on its name. */
export function listKey(list: ListConfig): string {
  const { name: _name, id: _id, ...rest } = list
  return JSON.stringify(rest)
}

export async function checkList(list: ListConfig, force = false): Promise<CheckEntry<ListCheck>> {
  const key = listKey(list)
  const cached = store.listChecks[key]
  if (cached && !force && cached.state !== 'error') return cached
  store.listChecks[key] = { state: 'loading' }
  try {
    const result = await api.checkList(list)
    store.listChecks[key] = { state: 'done', result }
  } catch (err) {
    store.listChecks[key] = { state: 'error', error: (err as Error).message }
  }
  return store.listChecks[key]
}

export async function checkGuide(url: string, force = false): Promise<CheckEntry<GuideCheck>> {
  const cached = store.guideChecks[url]
  if (cached && !force && cached.state !== 'error') return cached
  store.guideChecks[url] = { state: 'loading' }
  try {
    const result = await api.checkGuide(url)
    store.guideChecks[url] = { state: 'done', result }
  } catch (err) {
    store.guideChecks[url] = { state: 'error', error: (err as Error).message }
  }
  return store.guideChecks[url]
}

export function listName(idOrName: string): string {
  return store.data.lists.find(l => l.id === idOrName)?.name ?? idOrName
}
