<template>
  <div class="page">
    <div class="ph">
      <h1>Lists</h1>
      <span class="gap"></span>
      <button v-if="!ready || lists.length" type="button" class="btn" :disabled="!ready || lists.length >= MAX"
        :title="lists.length >= MAX ? `A configuration holds up to ${MAX} lists` : undefined" @click="openList(null)">
        <Icon name="plus" />Add list
      </button>
    </div>

    <div v-if="ready && !lists.length" class="panel">
      <div class="empty">
        <span class="tile"><Icon name="list" /></span>
        <h2>No lists yet</h2>
        <button type="button" class="btn primary" @click="openList(null)"><Icon name="plus" />Add list</button>
      </div>
    </div>

    <div v-else class="panel">
      <table class="tbl">
        <thead>
          <tr>
            <th>Name</th><th>Type</th><th>Host</th><th class="r">Channels</th><th class="r">With guide</th><th>Status</th>
            <th style="width:56px"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody v-if="!ready">
          <tr v-for="n in 3" :key="n">
            <td><span class="who"><span class="tile"></span><span class="sk" style="width:110px"></span></span></td>
            <td><span class="sk" style="width:80px"></span></td><td><span class="sk" style="width:120px"></span></td>
            <td class="r"><span class="sk" style="width:40px"></span></td><td class="r"><span class="sk" style="width:32px"></span></td>
            <td><span class="sk" style="width:64px"></span></td><td></td>
          </tr>
        </tbody>
        <tbody v-else>
          <tr v-for="(l, i) in lists" :key="l.id">
            <td class="namecell"><span class="who"><span class="tile"><Icon :name="PROVIDER_ICON[l.provider]" /></span><span class="nm ell">{{ l.name }}</span></span></td>
            <td class="muted">{{ PROVIDER_LABEL[l.provider] }}</td>
            <td class="muted hostcell"><span class="ell">{{ listHost(l) }}</span></td>
            <td class="r"><Num :entry="checkOf(l)" field="channels" /></td>
            <td class="r"><Num :entry="checkOf(l)" field="withGuide" /></td>
            <td class="statcell"><ListStatus :entry="checkOf(l)" /></td>
            <td><ListMenu :name="l.name" @edit="openList(l)" @recheck="recheck(l)" @remove="removeList(i)" /></td>
          </tr>
        </tbody>
      </table>
      <div class="cards">
        <template v-if="!ready">
          <div v-for="n in 3" :key="n" class="card">
            <span class="who"><span class="tile"></span><span class="sk" style="width:110px"></span></span>
            <div v-for="k in ['Type', 'Host', 'Channels', 'With guide']" :key="k" class="kv"><span>{{ k }}</span><span class="sk" style="width:60px"></span></div>
          </div>
        </template>
        <div v-for="(l, i) in (ready ? lists : [])" :key="l.id" class="card">
          <span class="who">
            <span class="tile"><Icon :name="PROVIDER_ICON[l.provider]" /></span><span class="nm ell">{{ l.name }}</span>
            <span class="gap"></span><ListStatus :entry="checkOf(l)" />
            <ListMenu :name="l.name" @edit="openList(l)" @recheck="recheck(l)" @remove="removeList(i)" />
          </span>
          <div class="kv"><span>Type</span><span>{{ PROVIDER_LABEL[l.provider] }}</span></div>
          <div class="kv"><span>Host</span><span class="ell">{{ listHost(l) }}</span></div>
          <div class="kv"><span>Channels</span><Num :entry="checkOf(l)" field="channels" /></div>
          <div class="kv"><span>With guide</span><Num :entry="checkOf(l)" field="withGuide" /></div>
        </div>
      </div>
    </div>

    <template v-if="!ready || lists.length">
      <div class="ph" style="margin-top:12px">
        <h2>Guides</h2>
        <span class="gap"></span>
        <span v-if="guidesFull" id="guides-full" class="muted limit">Up to {{ MAX_GUIDES }} guides</span>
        <button type="button" class="btn" :disabled="!ready || guidesFull" :title="guidesFull ? `A configuration holds up to ${MAX_GUIDES} guides` : undefined"
          :aria-describedby="guidesFull ? 'guides-full' : undefined" @click="openGuide(null)"><Icon name="plus" />Add guide</button>
      </div>
      <div class="panel">
        <div v-if="ready && !guideRows.length" class="empty small">
          <span class="tile"><Icon name="cal" /></span>
          <h2>No guides yet</h2>
        </div>
        <template v-else>
          <table class="tbl">
            <thead>
              <tr><th>Name</th><th>Host</th><th class="r">In the guide</th><th class="r">Your channels</th><th>Status</th><th style="width:56px"><span class="sr-only">Actions</span></th></tr>
            </thead>
            <tbody v-if="!ready">
              <tr v-for="n in 2" :key="n">
                <td><span class="who"><span class="tile"></span><span class="sk" style="width:110px"></span></span></td>
                <td><span class="sk" style="width:120px"></span></td><td class="r"><span class="sk" style="width:40px"></span></td>
                <td class="r"><span class="sk" style="width:32px"></span></td><td><span class="sk" style="width:64px"></span></td><td></td>
              </tr>
            </tbody>
            <tbody v-else>
              <tr v-for="g in guideRows" :key="g.key">
                <td class="namecell"><span class="who"><span class="tile"><Icon name="cal" /></span><span class="nm ell">{{ g.name }}</span></span></td>
                <td class="muted hostcell"><span class="ell">{{ g.host }}</span></td>
                <td class="r"><Num :entry="g.entry" :field="g.channelsField" /></td>
                <td class="r"><Num :entry="g.entry" :field="g.matchedField" /></td>
                <td class="statcell"><ListStatus :entry="g.entry" :empty="g.entry?.result?.[g.channelsField] === 0" /></td>
                <td>
                  <ListMenu v-if="g.guide" :name="g.name" kind="guide" @edit="openGuide(g.guide)" @recheck="recheckGuide(g.guide)" @remove="removeGuide(g.guide)" />
                  <ListMenu v-else-if="g.list" :name="g.name" kind="from-list" @edit="openList(g.list)" @recheck="recheck(g.list)" />
                </td>
              </tr>
            </tbody>
          </table>
          <div class="cards">
            <div v-for="g in (ready ? guideRows : [])" :key="g.key" class="card">
              <span class="who">
                <span class="tile"><Icon name="cal" /></span><span class="nm ell">{{ g.name }}</span>
                <span class="gap"></span><ListStatus :entry="g.entry" :empty="g.entry?.result?.[g.channelsField] === 0" />
                <ListMenu v-if="g.guide" :name="g.name" kind="guide" @edit="openGuide(g.guide)" @recheck="recheckGuide(g.guide)" @remove="removeGuide(g.guide)" />
              </span>
              <div class="kv"><span>Host</span><span class="ell">{{ g.host }}</span></div>
              <div class="kv"><span>In the guide</span><Num :entry="g.entry" :field="g.channelsField" /></div>
              <div class="kv"><span>Your channels</span><Num :entry="g.entry" :field="g.matchedField" /></div>
            </div>
          </div>
        </template>
      </div>
    </template>

    <ListDrawer :open="listDrawer.open" :list="listDrawer.list" @close="listDrawer.open = false" />
    <GuideDrawer :open="guideDrawer.open" :guide="guideDrawer.guide" @close="guideDrawer.open = false" />
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import Icon from '../../shared/Icon.vue'
import ListDrawer from '../components/ListDrawer.vue'
import GuideDrawer from '../components/GuideDrawer.vue'
import ListMenu from '../components/ListMenu.vue'
import ListStatus from '../components/ListStatus.vue'
import Num from '../components/Num.vue'
import type { GuideConfig, ListConfig } from '../api'
import { checkGuide, checkList, edit, listKey, store } from '../store'
import { hostOf, PROVIDER_ICON, PROVIDER_LABEL } from '../lib'

const MAX = 10
// Each guide is a full XMLTV download on every refresh: the backend takes 3
const MAX_GUIDES = 3
const ready = computed(() => store.phase === 'ready')
const lists = computed(() => store.data.lists)
const guides = computed(() => store.data.guides)
const guidesFull = computed(() => guides.value.length >= MAX_GUIDES)

const listDrawer = reactive({ open: false, list: null as ListConfig | null })
const guideDrawer = reactive({ open: false, guide: null as GuideConfig | null })

function listHost(l: ListConfig) {
  if (l.provider === 'xtream') return hostOf(l.xtreamUrl)
  if (l.provider === 'm3u') return hostOf(l.m3uUrl)
  return 'iptv-org.github.io'
}

const checkOf = (l: ListConfig) => store.listChecks[listKey(l)]

const guideRows = computed(() => {
  const rows: Array<{
    key: string; name: string; host: string; entry: any; channelsField: string; matchedField: string
    guide?: GuideConfig; list?: ListConfig
  }> = []
  for (const l of lists.value) {
    if (l.provider === 'iptv-org' || !l.enableEpg) continue
    rows.push({
      key: `list-${l.id}`, name: `From ${l.name}`, host: hostOf(l.epgUrl) || listHost(l),
      entry: checkOf(l), channelsField: 'withGuide', matchedField: 'withGuide', list: l,
    })
  }
  for (const g of guides.value) {
    rows.push({ key: `guide-${g.id}`, name: g.name, host: hostOf(g.url), entry: store.guideChecks[g.url], channelsField: 'channels', matchedField: 'matched', guide: g })
  }
  return rows
})

// Every list and guide gets its status once per page; the store caches the answers
watch([ready, () => JSON.stringify(lists.value), () => JSON.stringify(guides.value)], () => {
  if (!ready.value) return
  for (const l of lists.value) checkList(l)
  for (const g of guides.value) checkGuide(g.url)
}, { immediate: true })

function openList(l: ListConfig | null) { listDrawer.list = l; listDrawer.open = true }
function openGuide(g: GuideConfig | null) { guideDrawer.guide = g; guideDrawer.open = true }
function recheck(l: ListConfig) { checkList(l, true) }
function recheckGuide(g: GuideConfig) { checkGuide(g.url, true) }
function removeList(i: number) { edit(d => { d.lists.splice(i, 1) }) }
function removeGuide(g: GuideConfig) { edit(d => { d.guides = d.guides.filter(x => x.id !== g.id) }) }
</script>

<style scoped>
.namecell { max-width: 240px; }
.hostcell { max-width: 220px; }
.hostcell .ell { display: block; }
.statcell { max-width: 200px; }
.empty.small { padding: 32px 20px; }
.limit { font-size: 13px; }
.card .kv > span:last-child { max-width: 60%; }
</style>
