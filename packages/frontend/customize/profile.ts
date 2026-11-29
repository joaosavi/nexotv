import type { ChannelRule, ChannelSource, Profile, PreviewChannel } from './api'
import { normalizeName } from './lib'

/**
 * Edits on the curation profile of the draft. Channel rules match provider
 * channels by name (after normalizeName), so a source is a provider channel name.
 */

export function ruleFor(profile: Profile, name: string): ChannelRule | undefined {
  const key = normalizeName(name)
  return profile.channels.find(r => normalizeName(r.name) === key)
}

function dedupeSources(sources: ChannelSource[]): ChannelSource[] {
  const seen = new Set<string>()
  return sources.filter(s => {
    const k = `${s.list ?? ''}\u0000${normalizeName(s.match)}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

/** The rule of a channel the preview shows, created from its streams when the channel has none yet. */
export function ensureRule(profile: Profile, ch: PreviewChannel, catalog?: string): ChannelRule {
  const found = ruleFor(profile, ch.name)
  if (found) return found
  const rule: ChannelRule = {
    name: ch.name,
    ...(catalog ? { category: catalog } : {}),
    sources: dedupeSources(ch.streams.map(s => ({ match: s.channel, ...(s.label ? { label: s.label } : {}), ...(s.list ? { list: s.list } : {}) }))),
  }
  if (rule.sources.length === 0) rule.sources = [{ match: ch.name }]
  profile.channels.push(rule)
  return rule
}

export function sourceNames(profile: Profile, ch: PreviewChannel): string[] {
  const rule = ruleFor(profile, ch.name)
  const names = rule ? rule.sources.map(s => s.match) : ch.streams.map(s => s.channel)
  return names.length ? names : [ch.name]
}

export function hideNames(profile: Profile, names: string[]) {
  const have = new Set(profile.hideChannels.map(normalizeName))
  for (const n of names) {
    if (!have.has(normalizeName(n))) {
      profile.hideChannels.push(n)
      have.add(normalizeName(n))
    }
  }
}

export function showNames(profile: Profile, names: string[]) {
  const drop = new Set(names.map(normalizeName))
  // A rule that holds one of these names comes back whole
  for (const rule of profile.channels) {
    if (rule.sources.some(s => drop.has(normalizeName(s.match)))) rule.sources.forEach(s => drop.add(normalizeName(s.match)))
  }
  profile.hideChannels = profile.hideChannels.filter(n => !drop.has(normalizeName(n)))
}

export function isHidden(profile: Profile, name: string): boolean {
  const key = normalizeName(name)
  return profile.hideChannels.some(n => normalizeName(n) === key)
}

export function move<T>(arr: T[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return
  const [item] = arr.splice(from, 1)
  arr.splice(to, 0, item)
}

export function categoryExists(profile: Profile, name: string, except?: string): boolean {
  const key = normalizeName(name)
  return profile.categories.some(c => normalizeName(c.name) === key && c.name !== except)
}

export function renameCategory(profile: Profile, from: string, to: string) {
  const cat = profile.categories.find(c => c.name === from)
  if (!cat) return
  cat.name = to
  for (const r of profile.channels) if (r.category === from) r.category = to
}

export function deleteCategory(profile: Profile, name: string) {
  profile.categories = profile.categories.filter(c => c.name !== name)
  for (const r of profile.channels) if (r.category === name) delete r.category
}

/** Adds provider channels as streams of an existing channel, or as a new channel. */
export function addSources(profile: Profile, opts: { target?: PreviewChannel; newName?: string; catalog: string; sources: ChannelSource[] }) {
  if (opts.target) {
    const rule = ensureRule(profile, opts.target, opts.catalog)
    rule.sources = dedupeSources([...rule.sources, ...opts.sources])
    return rule
  }
  const name = (opts.newName || opts.sources[0]?.match || '').trim()
  const existing = ruleFor(profile, name)
  if (existing) {
    existing.sources = dedupeSources([...existing.sources, ...opts.sources])
    existing.category = opts.catalog
    return existing
  }
  const rule: ChannelRule = { name, category: opts.catalog, sources: dedupeSources(opts.sources) }
  profile.channels.push(rule)
  showNames(profile, opts.sources.map(s => s.match))
  return rule
}

/**
 * Moves a channel inside a catalog. The backend lists a catalog as its ruled
 * channels in rule order, then the rest in provider order, so the rows from the
 * top down to the lowest one the move touches all get a rule, and those rules
 * take, in the new order, the slots in `profile.channels` they already hold.
 * Rows below the move keep no rule and stay below.
 */
export function reorderCatalog(profile: Profile, rows: PreviewChannel[], from: number, to: number, catalog: string) {
  if (from === to || from < 0 || to < 0 || from >= rows.length || to >= rows.length) return
  const head = rows.slice(0, Math.max(from, to) + 1)
  const rules = head.map(ch => ensureRule(profile, ch, catalog))
  move(rules, from, to)
  const slots = rules.map(r => profile.channels.indexOf(r)).sort((a, b) => a - b)
  slots.forEach((slot, i) => { profile.channels[slot] = rules[i] })
}
