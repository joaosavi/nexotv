<template>
  <div class="app">
    <aside class="side" aria-label="Configuration">
      <a class="brand" href="#/lists"><LogoMark />NexoTV</a>
      <MenuButton align="left" class="cfg-wrap">
        <template #trigger="{ open, toggle, id }">
          <button type="button" class="cfg" :aria-expanded="open" aria-haspopup="menu" :aria-controls="id" @click="toggle">
            <span class="av">{{ initial }}</span>
            <span class="t">
              <span class="ell">{{ ready ? store.name : '' }}<span v-if="!ready" class="sk" style="width:96px"></span></span>
              <span class="ell">{{ configId }}</span>
            </span>
            <span class="gap"></span>
            <Icon name="chev" class="faint" />
          </button>
        </template>
        <ConfigMenu />
      </MenuButton>
      <nav class="navs" aria-label="Sections">
        <a v-for="n in NAV" :key="n.k" class="nav" :class="{ on: route === n.k }" :href="href(n.k)" :aria-current="route === n.k ? 'page' : undefined">
          <Icon :name="n.icon" />{{ n.label }}<span v-if="n.count" class="c">{{ ready ? fmt(n.count()) : '' }}</span>
        </a>
      </nav>
      <div class="bottom">
        <a class="nav" :href="DOCS_URL" target="_blank" rel="noopener"><Icon name="book" />Docs</a>
        <span class="ver">{{ version ? `v${version}` : '' }}</span>
      </div>
    </aside>

    <div class="main">
      <header class="bar">
        <MenuButton align="left" class="only-m mname">
          <template #trigger="{ open, toggle, id }">
            <button type="button" class="mname-btn" :aria-expanded="open" aria-haspopup="menu" :aria-controls="id" @click="toggle">
              <span class="ell">{{ ready ? store.name : 'NexoTV' }}</span><Icon name="chev" class="faint" />
            </button>
          </template>
          <ConfigMenu />
        </MenuButton>
        <span class="crumb"><template v-if="ready">{{ store.name }} / </template><b>{{ TITLES[route] }}</b></span>
        <span class="gap"></span>
        <span class="unsaved" :class="{ clean: !dirty }" role="status">
          <template v-if="ready && dirty"><i></i>Unsaved {{ fmt(unsavedCount) }}</template>
          <template v-else-if="ready">Saved</template>
        </span>
        <button v-if="ready && dirty" type="button" class="btn quiet" :disabled="store.saving" @click="discard">Discard</button>
        <button type="button" class="btn primary" :disabled="!ready || !dirty || store.saving" @click="save">
          {{ store.saving ? 'Saving…' : 'Save' }}<span v-if="ready && dirty" class="only-m cnt">{{ fmt(unsavedCount) }}</span>
        </button>
      </header>
      <nav class="mtabs" aria-label="Sections">
        <a v-for="n in NAV" :key="n.k" :class="{ on: route === n.k }" :href="href(n.k)" :aria-current="route === n.k ? 'page' : undefined">
          {{ n.label }}<b v-if="n.count && ready">{{ fmt(n.count()) }}</b>
        </a>
      </nav>

      <div v-if="store.saveErrors.length" class="save-errors" role="alert">
        <div class="save-errors-in">
          <h3>The configuration was not saved</h3>
          <ul><li v-for="(e, i) in store.saveErrors" :key="i">{{ e }}</li></ul>
        </div>
      </div>

      <div v-if="store.phase === 'error'" class="page">
        <div class="ph"><h1>{{ TITLES[route] }}</h1></div>
        <div class="panel"><div class="empty">
          <span class="tile"><Icon name="x" /></span>
          <h2>Cannot open this configuration</h2>
          <p class="muted" style="margin:0;text-align:center">{{ store.loadError }}</p>
          <button type="button" class="btn primary" @click="load">Try again</button>
        </div></div>
      </div>
      <ListsView v-else-if="route === 'lists'" />
      <CustomizeView v-else-if="route === 'customize'" />
      <InstallView v-else />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Icon, { type IconName } from '../../shared/Icon.vue'
import LogoMark from '../../shared/LogoMark.vue'
import MenuButton from '../components/MenuButton.vue'
import ConfigMenu from '../components/ConfigMenu.vue'
import ListsView from './ListsView.vue'
import CustomizeView from './CustomizeView.vue'
import InstallView from './InstallView.vue'
import { session } from '../api'
import { href, route, type Route } from '../router'
import { dirty, discard, load, save, store, unsavedCount } from '../store'
import { fmt } from '../lib'
import { DOCS_URL, version } from '../meta'

const ready = computed(() => store.phase === 'ready')
const initial = computed(() => (ready.value ? (store.name.trim()[0] ?? 'N').toUpperCase() : ''))
const configId = computed(() => store.saved?.id ?? session.id)

const TITLES: Record<Route, string> = { entry: '', create: '', lists: 'Lists', customize: 'Customize', install: 'Install' }

const NAV: Array<{ k: Route; label: string; icon: IconName; count?: () => number }> = [
  { k: 'lists', label: 'Lists', icon: 'list', count: () => store.data.lists.length },
  { k: 'customize', label: 'Customize', icon: 'layers', count: () => store.data.profile.categories.length },
  { k: 'install', label: 'Install', icon: 'dl' },
]
</script>

<style>
.app { display: flex; min-height: 100vh; }
.side { width: 232px; flex-shrink: 0; border-right: 1px solid var(--line); padding: 14px 12px; display: flex; flex-direction: column; gap: 4px; position: sticky; top: 0; height: 100vh; }
.brand { display: flex; align-items: center; gap: 10px; padding: 4px 8px 14px; font-weight: 600; color: var(--strong); font-size: 15px; }
.cfg-wrap { display: flex; margin-bottom: 12px; }
.cfg-wrap .menu { left: 0; right: 0; }
.cfg { width: 100%; display: flex; align-items: center; gap: 10px; padding: 8px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); cursor: pointer; text-align: left; font: 14px var(--sans); color: var(--text); }
.cfg:hover { background: var(--hover); }
.cfg .av { width: 28px; height: 28px; border-radius: 7px; background: #262626; display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: 13px; color: var(--strong); flex-shrink: 0; }
.cfg .t { display: flex; flex-direction: column; line-height: 1.3; min-width: 0; }
.cfg .t span:first-child { color: var(--strong); font-weight: 500; }
.cfg .t span:last-child { color: var(--faint); font-size: 13px; }
.navs { display: flex; flex-direction: column; gap: 4px; }
.nav { display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 10px; border-radius: 8px; color: var(--muted); }
.nav:hover { color: var(--strong); background: var(--hover); }
.nav.on { background: var(--hover); color: var(--strong); }
.nav .c { margin-left: auto; font-size: 13px; color: var(--faint); }
.side .bottom { margin-top: auto; display: flex; flex-direction: column; gap: 2px; }
.side .ver { padding: 8px 10px 0; font-size: 13px; color: var(--faint); min-height: 27px; }
.main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.unsaved { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 13px; white-space: nowrap; }
.unsaved i { width: 7px; height: 7px; border-radius: 50%; background: var(--amber); }
.bar .cnt { margin-left: 2px; }
.only-m { display: none; }
.mname-btn { display: flex; align-items: center; gap: 10px; font-weight: 600; color: var(--strong); min-width: 0; background: none; border: 0; padding: 0; height: 44px; cursor: pointer; font-size: 15px; }
.page { padding: 28px 32px 48px; display: flex; flex-direction: column; gap: 20px; max-width: 1180px; width: 100%; }
.ph { display: flex; align-items: center; gap: 10px; min-height: 34px; }
.mtabs { display: none; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 8px 16px; border-bottom: 1px solid var(--line); }
.mtabs a { height: 44px; display: flex; align-items: center; justify-content: center; gap: 6px; border-radius: 8px; color: var(--muted); }
.mtabs a.on { background: var(--hover); color: var(--strong); }
.mtabs a b { font-weight: 400; font-size: 13px; color: var(--faint); }
.empty { display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 56px 20px; }
.empty .tile { width: 44px; height: 44px; border-radius: 11px; }
.save-errors { padding: 16px 32px 0; }
.save-errors-in { max-width: 1116px; border: 1px solid rgba(248, 113, 113, .35); border-radius: 10px; padding: 12px 16px; display: flex; flex-direction: column; gap: 6px; }
.save-errors ul { margin: 0; padding-left: 18px; color: var(--red); font-size: 13px; }
.tbl { display: table; }
.cards { display: none; }
.card { padding: 14px 16px; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 2px; }
.card:last-child { border-bottom: 0; }
.card .who { margin-bottom: 6px; }
@media (max-width: 760px) {
  .side { display: none; }
  .page { padding: 20px 16px 40px; }
  .mtabs { display: grid; }
  .only-m { display: flex; }
  .unsaved:not(.clean) { display: none; }
  .save-errors { padding: 12px 16px 0; }
  .tbl { display: none; }
  .cards { display: flex; flex-direction: column; }
  td { height: 60px; }
}
</style>
