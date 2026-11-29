import type { ListProvider } from './api'

const numberFormat = new Intl.NumberFormat('en-US')
export const fmt = (n: number | null | undefined) => (typeof n === 'number' && isFinite(n) ? numberFormat.format(n) : '')

/** Same rule as the server: lowercase, no accents, single spaces. */
export function normalizeName(value: string): string {
  return value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

// Quality markers at the end of a provider name, in the order the server reads them.
const MARKER_TAIL: RegExp[] = [
  /\s*\(\s*alter(nativ[oa])?\s*\)$/i,
  /\s+4k$/i, /\s+uhd$/i, /\s+fhd$/i, /\s+hd\s*\+$/i, /\s+hd$/i, /\s+sd$/i, /\s+(h\.?265|hevc)$/i,
  /\+$/,
]

/** "BAND UHD" gives "BAND", "CNN BRASIL HD" gives "CNN BRASIL": the channel without its quality marker. */
export function baseName(name: string): string {
  let out = name.trim()
  for (let i = 0; i < 3; i++) {
    const hit = MARKER_TAIL.find(re => re.test(out))
    if (!hit) break
    const rest = out.replace(hit, '').trim()
    if (!rest) break
    out = rest
  }
  return out
}

/** The quality marker of a provider name, or '' when it has none. Used as the default stream label. */
export function markerOf(name: string): string {
  const base = baseName(name)
  return name.trim().slice(base.length).replace(/[()]/g, '').trim().toUpperCase()
}

export function uid(len = 8): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = new Uint8Array(len)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join('')
}

export function hostOf(url: string | undefined): string {
  if (!url) return ''
  try { return new URL(url).hostname } catch { return '' }
}

export function isHttpUrl(u: string): boolean {
  try {
    const p = new URL(u)
    return p.protocol === 'http:' || p.protocol === 'https:'
  } catch {
    return false
  }
}

export const PROVIDER_LABEL: Record<ListProvider, string> = {
  xtream: 'Xtream Codes',
  m3u: 'M3U playlist',
  'iptv-org': 'IPTV-org',
}

export const PROVIDER_ICON = { xtream: 'server', m3u: 'file', 'iptv-org': 'globe' } as const

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
