import type { SelectItem } from './MultiSelect.vue'

const IPTV_ORG_BASE = 'https://iptv-org.github.io/api'

export interface IptvOrgOptions { countries: SelectItem[]; categories: SelectItem[] }

let pending: Promise<IptvOrgOptions> | null = null

/**
 * Countries (value: upper-case code) and categories (value: id) of iptv-org,
 * sorted by name. One download per page; a failed one is tried again on the next call.
 */
export function loadIptvOrgOptions(): Promise<IptvOrgOptions> {
  if (!pending) {
    pending = Promise.all([
      fetch(`${IPTV_ORG_BASE}/countries.json`).then(r => r.json()),
      fetch(`${IPTV_ORG_BASE}/categories.json`).then(r => r.json()),
    ]).then(([countriesRaw, categoriesRaw]) => ({
      countries: [...countriesRaw]
        .sort((a: any, b: any) => a.name.localeCompare(b.name))
        .map((c: any) => ({ label: `${c.name} (${c.code.toUpperCase()})`, value: c.code.toUpperCase(), tag: String(c.name).trim() })),
      categories: [...categoriesRaw]
        .sort((a: any, b: any) => a.name.localeCompare(b.name))
        .map((c: any) => ({ label: c.name.charAt(0).toUpperCase() + c.name.slice(1), value: c.id })),
    }))
    pending.catch(() => { pending = null })
  }
  return pending
}
