/** Typed client for /customize/api. The session token lives in sessionStorage and goes as a Bearer token. */

export type ListProvider = 'xtream' | 'm3u' | 'iptv-org'
export type PosterShape = 'poster' | 'square' | 'landscape'

export interface ListConfig {
  id: string
  name: string
  provider: ListProvider
  xtreamUrl?: string
  xtreamUsername?: string
  xtreamPassword?: string
  /** MPEG-TS links; absent means HLS */
  xtreamOutput?: 'ts'
  m3uUrl?: string
  epgUrl?: string
  enableEpg?: boolean
  epgOffsetHours?: number
  iptvOrgCountry?: string
  iptvOrgCategory?: string
  globalUserAgent?: string
}

export interface GuideConfig { id: string; name: string; url: string }

export interface ChannelSource { match: string; label?: string; list?: string }
export interface ChannelRule { name: string; category?: string; logo?: string; guide?: string; sources: ChannelSource[] }
export interface CategoryRule { name: string; groups: string[] }
export interface Profile {
  categories: CategoryRule[]
  otherGroups: 'keep' | 'hide'
  hideGroups: string[]
  hideChannels: string[]
  channels: ChannelRule[]
  mergeVariants: boolean
  variantLabels: Record<string, string>
  keepSeparate: string[]
  /** Fields this client does not know yet travel through untouched. */
  [extra: string]: unknown
}

export interface ConfigData {
  lists: ListConfig[]
  guides: GuideConfig[]
  profile: Profile
  posterShape?: PosterShape
}

export interface SavedConfig { id: string; name: string; data: ConfigData; updatedAt: number | string }

export interface ListCheck { status: 'ok' | 'error'; message?: string; channels: number; groups: number; withGuide: number }
export interface GuideCheck {
  status: 'ok' | 'error'
  message?: string
  channels: number
  matched: number
  withoutGuide: number
  matches: Array<{ channel: string; guideId: string }>
  ids?: string[]
}

export interface ProviderChannel { id: string; name: string; logo?: string }
export interface ProviderGroup { name: string; channels: ProviderChannel[] }
export interface ProviderList { id: string; name: string; groups: ProviderGroup[] }
export interface ChannelsResponse { lists: ProviderList[] }

export interface PreviewStream { label: string; channel: string; list: string }
export interface PreviewChannel { id: string; name: string; logo?: string; guide?: string; streams: PreviewStream[] }
export interface PreviewCatalog { name: string; channels: PreviewChannel[] }
export interface Preview {
  catalogs: PreviewCatalog[]
  other: { count: number; shown: boolean }
  hidden: Array<{ id: string; name: string; list: string }>
  unmatched: string[]
}

export interface ImportPreview {
  catalogs: number
  channels: number
  logoUrls: number
  guides: number
  /** Lists stay as they are: a file never carries them. */
  lists: number
  skipped: Array<{ name: string; reason: string }>
  /** Imported, with something to fix by hand. */
  warnings: Array<{ name: string; reason: string }>
  removed: { catalogs: number; channelEdits: number; guides: number }
  added: { catalogs: number; merged: number; channels: number; guides: number }
  data: ConfigData
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly errors: string[] = [],
    readonly triesLeft?: number,
  ) {
    super(message)
  }
}

const BASE = '/customize/api'
const TOKEN_KEY = 'nexotv.customize.session'

function readToken(): string {
  try { return sessionStorage.getItem(TOKEN_KEY) ?? '' } catch { return '' }
}

let token = readToken()
const expiredListeners = new Set<() => void>()

export const session = {
  get token() { return token },
  set(next: string) {
    token = next
    try { sessionStorage.setItem(TOKEN_KEY, next) } catch { /* private mode keeps it in memory */ }
  },
  clear() {
    token = ''
    try { sessionStorage.removeItem(TOKEN_KEY) } catch { /* ignore */ }
  },
  /** The id is the first part of the token: `<id>.<expMs>.<hmac>`. */
  get id() { return token.split('.')[0] ?? '' },
  onExpired(fn: () => void) { expiredListeners.add(fn); return () => expiredListeners.delete(fn) },
}

async function call<T>(method: string, path: string, body?: unknown, opts: { auth?: boolean; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const auth = opts.auth !== false
  if (auth && token) headers.Authorization = `Bearer ${token}`
  let res: Response
  try {
    res = await fetch(BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: opts.signal,
    })
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0)
  }
  if (res.status === 204) return undefined as T
  let payload: any = null
  try { payload = await res.json() } catch { payload = null }
  if (!res.ok) {
    // A wrong password (change password) answers 401 with triesLeft; any other 401 means the session ended
    if (res.status === 401 && auth && token && typeof payload?.triesLeft !== 'number') {
      session.clear()
      expiredListeners.forEach(fn => fn())
    }
    const errors: string[] = Array.isArray(payload?.errors) ? payload.errors : []
    const message = payload?.error || errors[0] || `The server answered HTTP ${res.status}.`
    throw new ApiError(message, res.status, errors, typeof payload?.triesLeft === 'number' ? payload.triesLeft : undefined)
  }
  return payload as T
}

export const api = {
  info: () => call<{ enabled: true }>('GET', '/info', undefined, { auth: false }),
  createConfig: (name: string, password: string) =>
    call<{ id: string; token: string }>('POST', '/configs', { name, password }, { auth: false }),
  openSession: (id: string, password: string) =>
    call<{ token: string }>('POST', '/session', { id, password }, { auth: false }),
  getConfig: () => call<SavedConfig>('GET', '/config'),
  saveConfig: (name: string, data: ConfigData) => call<{ updatedAt: number | string }>('PUT', '/config', { name, data }),
  changePassword: (current: string, next: string) => call<{ token: string }>('PUT', '/password', { current, next }),
  checkList: (list: ListConfig, signal?: AbortSignal) => call<ListCheck>('POST', '/lists/check', { list }, { signal }),
  channels: (data: ConfigData, signal?: AbortSignal) => call<ChannelsResponse>('POST', '/channels', { data }, { signal }),
  checkGuide: (url: string, signal?: AbortSignal) => call<GuideCheck>('POST', '/guides/check', { url }, { signal }),
  preview: (data: ConfigData, signal?: AbortSignal) => call<Preview>('POST', '/preview', { data }, { signal }),
  importPreview: (file: unknown, mode: 'replace' | 'add') => call<ImportPreview>('POST', '/import/preview', { file, mode }),
  /** The export is an attachment: fetch it with the token and hand the browser a file. */
  async exportFile(): Promise<Blob> {
    let res: Response
    try {
      res = await fetch(`${BASE}/export`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
    } catch {
      throw new ApiError('Cannot reach the server. Check your connection and try again.', 0)
    }
    if (!res.ok) {
      if (res.status === 401) { session.clear(); expiredListeners.forEach(fn => fn()) }
      throw new ApiError(`The export failed (HTTP ${res.status}).`, res.status)
    }
    return res.blob()
  },
}

export function emptyProfile(): Profile {
  return {
    categories: [], otherGroups: 'keep', hideGroups: [], hideChannels: [], channels: [],
    mergeVariants: false, variantLabels: {}, keepSeparate: [],
  }
}

export function emptyData(): ConfigData {
  return { lists: [], guides: [], profile: emptyProfile() }
}
