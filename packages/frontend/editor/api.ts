/** Typed calls to the curation editor API, with the password as a Bearer token. */

export interface ChannelSource { match: string; label?: string }
export interface ChannelRule { name: string; category?: string; logo?: string; guide?: string; sources: ChannelSource[] }
export interface CategoryRule { name: string; groups: string[] }
export interface Profile {
  categories: CategoryRule[]
  otherGroups: 'keep' | 'hide'
  hideGroups: string[]
  hideChannels: string[]
  channels: ChannelRule[]
  mergeVariants: boolean
  variantLabels: Partial<Record<VariantToken, string>>
  keepSeparate: string[]
  /** Extra XMLTV guides; the editor keeps them as the file has them. */
  guides: string[]
}

export const VARIANT_TOKENS = ['4K', 'UHD', 'FHD', 'HD+', 'HD', 'SD', 'H265', 'ALT', 'NONE'] as const
export type VariantToken = typeof VARIANT_TOKENS[number]

export interface ProfileSummary { name: string; updatedAt: string; channels: number; categories: number }
export interface SourceGroup { name: string; channels: number }
export interface SourceChannel { name: string; group: string; logo: string | null }
export interface Source { provider: string; groups: SourceGroup[]; channels: SourceChannel[] }
export interface CurationReport {
  channels: number
  hiddenChannels: number
  renamedChannels: number
  mergedChannels: number
  mergedSources: number
  merges: string[]
  unmatched: string[]
}
export interface Preview { genres: SourceGroup[]; report: CurationReport }

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly errors: string[] = []) {
    super(message)
  }
}

export function emptyProfile(): Profile {
  return {
    categories: [], otherGroups: 'keep', hideGroups: [], hideChannels: [], channels: [],
    mergeVariants: false, variantLabels: {}, keepSeparate: [], guides: [],
  }
}

/** Same rule as the server: lowercase, no accents, single spaces. */
export function normalizeName(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function createApi(password: () => string) {
  async function call<T>(method: string, path: string, body?: unknown, contentType = 'application/json'): Promise<T> {
    let res: Response
    try {
      res = await fetch(`/curation/api${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${password()}`,
          ...(body !== undefined ? { 'Content-Type': contentType } : {}),
        },
        body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
      })
    } catch {
      throw new ApiError('The server did not answer. Check that it is running and try again.', 0)
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new ApiError(data.error || `The server answered HTTP ${res.status}.`, res.status, data.errors || [])
    return data as T
  }

  return {
    session: () => call<{ ok: true }>('GET', '/session'),
    profiles: () => call<ProfileSummary[]>('GET', '/profiles'),
    profile: (name: string) => call<{ profile: Profile; logos: string[] }>('GET', `/profiles/${name}`),
    save: (name: string, profile: Profile) => call<{ ok: true }>('PUT', `/profiles/${name}`, profile),
    uploadLogo: (name: string, file: string, image: Blob) =>
      call<{ ok: true; url: string }>('PUT', `/profiles/${name}/logos/${file}`, image, image.type),
    source: (addonUrl: string) => call<Source>('POST', '/source', { addonUrl }),
    preview: (addonUrl: string, name: string, profile: Profile) => call<Preview>('POST', '/preview', { addonUrl, name, profile }),
    installLink: (addonUrl: string, name: string) => call<{ url: string }>('POST', '/install-link', { addonUrl, name }),
  }
}

export type Api = ReturnType<typeof createApi>
