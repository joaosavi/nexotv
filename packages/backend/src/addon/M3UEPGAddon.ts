import crypto from 'crypto';
import LRUCache from '../utils/lruCache';
import * as sqliteCache from '../utils/sqliteCache';
import { makeLogger } from '../utils/logger';
import { parseEPG, getCurrentProgram, getUpcomingPrograms } from '../parsers/epgParser';
import env from '../config/env';
import * as xtreamProvider from '../providers/xtreamProvider';
import { toXtreamOutput, XtreamOutput } from '../providers/xtreamOutput';
import * as iptvOrgProvider from '../providers/iptvOrgProvider';
import * as m3uProvider from '../providers/m3uProvider';
import * as multiProvider from '../providers/multiProvider';
import type { MultiSpec } from '../providers/multiProvider';
import { SourceReport, computeStats, formatCount } from './sourceReport';
import { applyCuration, CuratedList } from '../curation/apply';
import { loadProfile, logoVersion } from '../curation/store';
import { extraProgrammes, loadExtraGuides } from '../curation/guides';
import { Profile, isProfileName } from '../curation/schema';

const CACHE_ENABLED = env.CACHE_ENABLED;
const CACHE_TTL_MS = env.CACHE_TTL_MS;
const MAX_CACHE_ENTRIES = env.MAX_CACHE_ENTRIES;

// Workers keep a build for one request and share only serialized provider data.
export const REUSE_BUILDS = CACHE_ENABLED && !env.WORKER;
interface ProviderCache {
    get(key: string): any;
    set(key: string, value: unknown, ttlMs: number): Promise<void> | void;
    del(key: string): Promise<void> | void;
}

let channelsCache: ProviderCache = { get: sqliteCache.getRaw, set: sqliteCache.setRaw, del: sqliteCache.del };
let guideCache: ProviderCache = sqliteCache;

export function useProviderCache(cache: ProviderCache) {
    channelsCache = guideCache = cache;
}

if (CACHE_ENABLED && !env.WORKER) {
    sqliteCache.init(env.SQLITE_PATH);
}

export const buildPromiseCache = new LRUCache({ max: MAX_CACHE_ENTRIES, ttl: CACHE_TTL_MS });

const PROVIDER_MAP: Record<string, { fetchData: (addon: any) => Promise<void> }> = {
    'xtream': xtreamProvider,
    'iptv-org': iptvOrgProvider,
    'm3u': m3uProvider,
    'multi': multiProvider,
};

export interface AddonConfig {
    provider?: string;
    xtreamUrl?: string;
    xtreamUsername?: string;
    xtreamPassword?: string;
    m3uUrl?: string;
    epgUrl?: string;
    enableEpg?: boolean;
    epgOffsetHours?: number | string;
    reformatLogos?: boolean;
    iptvOrgCountry?: string;
    iptvOrgCategory?: string;
    instanceId?: string;
    catalogName?: string;
    /** Channel artwork: portrait (default), square or 16:9 landscape. */
    posterShape?: PosterShape;
    globalUserAgent?: string;
    /** Stream format of an Xtream panel's links: HLS (default) or MPEG-TS, the panel's `output`. */
    xtreamOutput?: XtreamOutput;
    /** Curation profile name; read only when the host sets CURATION_DIR. */
    curation?: string;
    /** The lists, guides and profile of a Customize configuration (provider 'multi'). */
    multi?: MultiSpec;
}

/**
 * The curation profile an install uses, or null. Without CURATION_DIR the field is
 * ignored entirely, so a token that carries it behaves like one that does not.
 */
export function curationOf(config: AddonConfig): string | null {
    return env.CURATION_DIR && isProfileName(config.curation) ? config.curation : null;
}

interface CuratedState {
    channels: any[];
    profile: Profile;
    base: string | null;
    list: CuratedList;
    map: Map<string, any>;
}

export type PosterShape = 'poster' | 'square' | 'landscape';

const POSTER_SIZES: Record<PosterShape, [number, number]> = {
    poster: [250, 375],
    square: [300, 300],
    landscape: [480, 270],
};

function toPosterShape(value: unknown): PosterShape {
    return value === 'landscape' || value === 'square' ? value : 'poster';
}

/**
 * Genre order for the catalog: the provider's own group order first (Xtream
 * category list), then groups in the order their first channel appears.
 * iptv-org has no meaningful order, so its groups stay alphabetical.
 */
export function orderGroups(channels: any[], providerOrder: string[] | null, alphabetical: boolean): string[] {
    const present: string[] = [];
    const seen = new Set<string>();
    for (const c of channels) {
        const raw = c.category || c.attributes?.['group-title'];
        if (!raw) continue;
        const g = String(raw).trim();
        if (!g || seen.has(g)) continue;
        seen.add(g);
        present.push(g);
    }
    if (alphabetical) return present.sort((a, b) => a.localeCompare(b));
    const ordered: string[] = [];
    for (const g of providerOrder ?? []) {
        const name = String(g).trim();
        if (seen.has(name) && !ordered.includes(name)) ordered.push(name);
    }
    for (const g of present) if (!ordered.includes(g)) ordered.push(g);
    return ordered;
}

/**
 * The native Stremio guide holds days of programmes per channel, so it stays
 * off unless the host opts in with EPG_NATIVE_ENABLED (self-hosted instances).
 */
export function isNativeEpg(config: AddonConfig): boolean {
    const provider = config.provider || 'xtream';
    // A Customize configuration has the grid when one of its lists would have it in a Lite install
    if (provider === 'multi') return !!config.multi?.lists.some(l => isNativeEpg({ ...l }));
    return env.EPG_NATIVE_ENABLED && !!config.enableEpg && (provider === 'm3u' || provider === 'xtream');
}

function stableStringify(obj: any) {
    return JSON.stringify(obj, Object.keys(obj).sort());
}

export function createCacheKey(config: AddonConfig) {
    const provider = config.provider || 'xtream';
    // A configuration keeps its merged channel ids while its lists and artwork change
    if (provider === 'multi') {
        return crypto.createHash('md5').update(stableStringify({ provider, configId: config.multi?.configId ?? null })).digest('hex');
    }
    let minimal: any;
    if (provider === 'iptv-org') {
        minimal = {
            provider,
            iptvOrgCountry: config.iptvOrgCountry || null,
            iptvOrgCategory: config.iptvOrgCategory || null,
        };
    } else if (provider === 'm3u') {
        minimal = {
            provider,
            m3uUrl: config.m3uUrl || null,
            enableEpg: !!config.enableEpg,
            epgUrl: config.epgUrl || null,
            epgOffsetHours: config.epgOffsetHours,
            reformatLogos: !!config.reformatLogos,
            globalUserAgent: config.globalUserAgent || null,
        };
    } else {
        minimal = {
            provider: 'xtream',
            epgUrl: config.epgUrl,
            enableEpg: !!config.enableEpg,
            xtreamUrl: config.xtreamUrl,
            xtreamUsername: config.xtreamUsername,
            epgOffsetHours: config.epgOffsetHours,
            reformatLogos: !!config.reformatLogos
        };
    }
    // Only a non-default shape joins the key, so existing channel ids stay the same
    const shape = toPosterShape(config.posterShape);
    if (shape !== 'poster') minimal.posterShape = shape;
    return crypto.createHash('md5').update(stableStringify(minimal)).digest('hex');
}

/**
 * Key for builds and stored data. The cache key leaves the Xtream password out so
 * channel ids survive a password change, but data fetched with one password holds
 * stream URLs with that password, so it must never be served to another one.
 */
export function createStorageKey(config: AddonConfig, cacheKey = createCacheKey(config)) {
    // Combined data of a configuration is valid only for the lists it was built from
    if (config.provider === 'multi') return `${cacheKey}:${config.multi?.fingerprint ?? ''}`;
    if ((config.provider || 'xtream') !== 'xtream') return cacheKey;
    const secret = crypto.createHash('sha256').update(String(config.xtreamPassword ?? '')).digest('hex').slice(0, 16);
    // The stored channels hold the stream URLs, whose extension is the output format; the ids do not change with it
    const output = toXtreamOutput(config.xtreamOutput);
    return `${cacheKey}:${secret}${output === 'm3u8' ? '' : `:${output}`}`;
}

export class M3UEPGAddon {
    providerName: string;
    config: AddonConfig;
    manifestRef: any;
    cacheKey: string;
    storageKey: string;
    idPrefix: string;
    updateInterval: number;
    channels: any[];
    channelMap: Map<string, any>;
    /** Group names in the provider's order, when the provider has one (Xtream categories). */
    groupOrder: string[] | null = null;
    epgData: Record<string, any[]>;
    lastUpdate: number;
    m3uEtag: string | null;
    m3uLastModified: string | null;
    iptvOrgEtag: string | null;
    xtreamEtag: string | null;
    lastEpgUpdate: number | null;
    _evictTimer: any;
    private _updateTimer: ReturnType<typeof setInterval> | null;
    _loadPromise: any;
    firstCatalogRefreshDone: boolean;
    firstCatalogRefreshPromise: any;
    private _consecutiveRefreshFailures = 0;
    private _refreshFailedAt: number | null = null;
    private _timerConsecutiveFailures = 0;
    private _timerPausedUntil: number | null = null;
    cacheTtl: number;
    nativeEpg: boolean;
    /** Steps of the provider fetch in progress, read by the providers. */
    report: SourceReport | null = null;
    /** Steps and counts of the last finished provider fetch, read by the check endpoint. */
    lastReport: SourceReport | null = null;
    log: ReturnType<typeof makeLogger>;
    /** Curation profile of this install (null without CURATION_DIR). */
    curationName: string | null;
    /** Origin of the latest request, used to build absolute URLs for curated logos. */
    publicBaseUrl: string | null = null;
    private _curated: CuratedState | null = null;
    private _genresProfile: Profile | null = null;

    constructor(config: AddonConfig = {}, manifestRef?: any) {
        this.providerName = config.provider || 'xtream';
        this.config = config;
        this.manifestRef = manifestRef;
        this.cacheKey = createCacheKey(config);
        this.storageKey = createStorageKey(config, this.cacheKey);
        this.idPrefix = this.cacheKey.slice(0, 8);
        this.updateInterval = env.UPDATE_INTERVAL_MS;
        this.channels = [];
        this.channelMap = new Map();
        this.epgData = {};
        this.lastUpdate = 0;
        this.m3uEtag = null;
        this.m3uLastModified = null;
        this.iptvOrgEtag = null;
        this.xtreamEtag = null;
        this.lastEpgUpdate = null;
        this._evictTimer = null;
        this._updateTimer = null;
        this._loadPromise = null;
        this.firstCatalogRefreshDone = false;
        this.firstCatalogRefreshPromise = null;
        const TTL_MAP: Record<string, number> = {
            'iptv-org': env.IPTV_ORG_CACHE_TTL_MS,
            'm3u': env.M3U_CACHE_TTL_MS,
        };
        this.cacheTtl = TTL_MAP[this.providerName] ?? CACHE_TTL_MS;
        this.nativeEpg = isNativeEpg(config);
        this.curationName = curationOf(config);
        this.log = makeLogger();

        if (typeof this.config.epgOffsetHours === 'string') {
            const n = parseFloat(this.config.epgOffsetHours);
            if (!isNaN(n)) this.config.epgOffsetHours = n;
        }
        if (typeof this.config.epgOffsetHours !== 'number' || !isFinite(this.config.epgOffsetHours as number))
            this.config.epgOffsetHours = 0;
        if (Math.abs(this.config.epgOffsetHours as number) > 48)
            this.config.epgOffsetHours = 0;

        if (this.providerName === 'iptv-org' || this.providerName === 'm3u') {
            this.config.reformatLogos = true;
        }

        this.log.debug('Addon instance created', {
            provider: this.providerName,
            cacheKey: this.cacheKey,
            epgOffsetHours: this.config.epgOffsetHours
        });
    }

    async saveChannelsToCache() {
        if (!CACHE_ENABLED) return;
        await channelsCache.set('addon:channels:' + this.storageKey, {
            channels: this.channels,
            groupOrder: this.groupOrder,
            lastUpdate: this.lastUpdate,
            m3uEtag: this.m3uEtag ?? null,
            m3uLastModified: this.m3uLastModified ?? null,
            iptvOrgEtag: this.iptvOrgEtag ?? null,
            xtreamEtag: this.xtreamEtag ?? null,
            lastEpgUpdate: this.lastEpgUpdate ?? null,
        }, this.cacheTtl);
        this.log.debug('Channels saved to cache', { count: this.channels.length });
    }

    async loadChannelsFromCache() {
        if (!CACHE_ENABLED) return;
        const cached = await channelsCache.get('addon:channels:' + this.storageKey);
        if (cached) {
            this.channels = cached.channels || [];
            this.channelMap = new Map(this.channels.map(c => [c.id, c]));
            this.groupOrder = Array.isArray(cached.groupOrder) ? cached.groupOrder : null;
            this.lastUpdate = cached.lastUpdate || 0;
            this.m3uEtag = cached.m3uEtag ?? null;
            this.m3uLastModified = cached.m3uLastModified ?? null;
            this.iptvOrgEtag = cached.iptvOrgEtag ?? null;
            this.xtreamEtag = cached.xtreamEtag ?? null;
            this.lastEpgUpdate = cached.lastEpgUpdate ?? null;
            this.log.debug('Channels loaded from cache', { count: this.channels.length });
        }
    }

    epgCacheKey() {
        return 'addon:epg:' + this.storageKey + (this.nativeEpg ? ':native' : '');
    }

    async saveEpgToCache() {
        if (!CACHE_ENABLED) return;
        if (!this.epgData || Object.keys(this.epgData).length === 0) return;
        await guideCache.set(this.epgCacheKey(), { epgData: this.epgData }, this.cacheTtl);
        this.log.debug('EPG saved to cache', { channels: Object.keys(this.epgData).length });
    }

    async loadEpgFromCache() {
        if (!CACHE_ENABLED) return;
        const cached = await guideCache.get(this.epgCacheKey());
        if (cached) {
            this.epgData = cached.epgData || {};
            this.log.debug('EPG loaded from cache', { channels: Object.keys(this.epgData).length });
        }
    }

    async ensureEpgLoaded() {
        await this.loadProfileGuides();
        if (this.epgData && Object.keys(this.epgData).length > 0) return;
        if (!CACHE_ENABLED) return;
        await this.loadEpgFromCache();
    }

    /** Guide URLs of this install's profile; empty without a profile. */
    private profileGuides(): string[] {
        if (this.config.multi) return this.config.multi.guides.map(g => g.url);
        if (!this.curationName) return [];
        return loadProfile(this.curationName)?.guides ?? [];
    }

    get guideDays(): number | undefined {
        return this.nativeEpg ? env.EPG_NATIVE_DAYS : undefined;
    }

    /** Downloads the profile's extra guides the first time; later calls refresh them in the background. */
    async loadProfileGuides() {
        const urls = this.profileGuides();
        if (urls.length) await loadExtraGuides(urls, this.guideDays);
    }

    /**
     * Programmes of a channel: its guide id in the provider guide. A channel whose
     * profile rule sets `guide` also reads the profile's guides, then falls back to
     * the id the provider sent, so a wrong `guide` never costs the provider guide.
     */
    programmesOf(item: any): any[] | undefined {
        const epgId: string | undefined = item?.attributes?.['tvg-id'] || item?.attributes?.['tvg-name'];
        const own = epgId ? this.epgData[epgId] : undefined;
        if (!item?.profileGuide || (Array.isArray(own) && own.length > 0)) return own;
        const urls = this.profileGuides();
        const extra = epgId && urls.length ? extraProgrammes(urls, this.guideDays, epgId) : undefined;
        if (extra) return extra;
        const fallback = item.providerGuideId ? this.epgData[item.providerGuideId] : undefined;
        return Array.isArray(fallback) && fallback.length > 0 ? fallback : own;
    }

    buildGenresInManifest() {
        if (!this.manifestRef) return;
        const tvCatalog = this.manifestRef.catalogs.find((c: any) => c.id === 'iptv_channels');
        if (tvCatalog) {
            const curated = this.curated();
            const groups = curated ? [...curated.list.genres] : orderGroups(this.channels, this.groupOrder, this.providerName === 'iptv-org');
            if (curated) this._genresProfile = curated.profile;
            if (!groups.includes('All Channels')) groups.unshift('All Channels');
            tvCatalog.genres = groups;

            const genreExtra = tvCatalog.extra.find((e: any) => e.name === 'genre');
            if (genreExtra) {
                genreExtra.options = groups;
            }
        }
        this.log.debug('Catalog genres built', { tvGenres: tvCatalog?.genres?.length || 0 });
    }

    async updateData(force = false) {
        const now = Date.now();
        if (!force && CACHE_ENABLED) {
            if (this.lastUpdate && now - this.lastUpdate < this.updateInterval) {
                this.log.debug('Skip update (global interval)');
                return;
            }
            if (this.channels.length && now - this.lastUpdate < env.MIN_UPDATE_INTERVAL_MS) {
                this.log.debug('Skip update (recent minor interval)');
                return;
            }
        }
        const report = new SourceReport();
        this.report = report;
        try {
            const start = Date.now();
            const providerModule = PROVIDER_MAP[this.providerName];
            if (!providerModule) throw new Error(`Unknown provider: ${this.providerName}`);
            const epgUpdateTimeBefore = this.lastEpgUpdate;
            await providerModule.fetchData(this);
            await this.finishReport(report);
            this.channelMap = new Map(this.channels.map(c => [c.id, c]));
            this.lastUpdate = Date.now();
            if (CACHE_ENABLED && this.channels.length > 0) {
                await this.saveChannelsToCache();
                if (this.lastEpgUpdate !== epgUpdateTimeBefore) {
                    await this.saveEpgToCache();
                }
            }
            this.buildGenresInManifest();
            this.log.debug('Data update complete', {
                channels: this.channels.length,
                ms: Date.now() - start
            });
        } catch (e: any) {
            this.log.error('[UPDATE] Failed:', e.message);
            throw e;
        } finally {
            report.finishedAt = Date.now();
            this.report = null;
            this.lastReport = report;
        }
    }

    /** Counts what the fetch produced and writes the counts into the step details. */
    private async finishReport(report: SourceReport) {
        // A guide kept from an earlier download lives in the cache, not in memory
        if (Object.keys(this.epgData).length === 0 && report.steps.some(s => s.id === 'guide' && s.status === 'skip')) {
            await this.loadEpgFromCache();
        }
        const stats = computeStats(this.channels, this.epgData);
        report.stats = stats;
        for (const step of report.steps) {
            if (step.id === 'channels' && step.status === 'ok') {
                step.detail = `${formatCount(stats.channels)} in ${formatCount(stats.groups)} groups`;
            } else if (step.id === 'guide' && step.status === 'ok') {
                step.detail = `${formatCount(stats.channelsWithGuide)} of ${formatCount(stats.channels)} channels matched`;
            }
        }
    }

    private _getRefreshCooldownMs(): number {
        if (this._consecutiveRefreshFailures <= 0) return 0;
        if (this._consecutiveRefreshFailures === 1) return 60_000;      // 1 min
        if (this._consecutiveRefreshFailures === 2) return 5 * 60_000;  // 5 min
        return 30 * 60_000;                                              // 30 min
    }

    async refreshOnFirstCatalogRequest() {
        if (env.WORKER) return; // The request already checked updateInterval in createAddon
        // Exponential backoff: don't hammer a failing provider
        if (this._refreshFailedAt !== null) {
            const cooldown = this._getRefreshCooldownMs();
            if (Date.now() - this._refreshFailedAt < cooldown) return;
        }

        if (this.firstCatalogRefreshDone) return;
        if (this.firstCatalogRefreshPromise) {
            await this.firstCatalogRefreshPromise;
            return;
        }

        const JUST_FETCHED_MS = 2 * 60 * 1000;
        if (this.lastUpdate && (Date.now() - this.lastUpdate < JUST_FETCHED_MS)) {
            this.firstCatalogRefreshDone = true;
            return;
        }

        this.firstCatalogRefreshPromise = (async () => {
            // Reset ETags so the forced re-fetch is unconditional (not a 304).
            // Without this, channels evicted from RAM + a cached ETag would cause
            // fetchData to get a 304, save 0 channels, and wipe the valid cache.
            this.m3uEtag = null;
            this.m3uLastModified = null;
            this.iptvOrgEtag = null;
            this.xtreamEtag = null;
            // The guide cache goes away below, so the guide must download again; a
            // lastEpgUpdate restored from the channel cache would skip it as recent and
            // leave the install without a guide for EPG_UPDATE_INTERVAL_MS
            this.lastEpgUpdate = null;
            if (CACHE_ENABLED) {
                await channelsCache.del('addon:channels:' + this.storageKey);
                await guideCache.del(this.epgCacheKey());
            }
            await this.updateData(true);
            this.firstCatalogRefreshDone = true;
            this.log.debug('Bootstrap catalog refresh completed', {
                cacheKey: this.cacheKey,
                channels: this.channels.length
            });
        })();

        try {
            await this.firstCatalogRefreshPromise;
            this._consecutiveRefreshFailures = 0;  // reset on success
            this._refreshFailedAt = null;
        } catch (e) {
            this._consecutiveRefreshFailures++;
            this._refreshFailedAt = Date.now();
            throw e;
        } finally {
            this.firstCatalogRefreshPromise = null;
        }
    }

    /**
     * The curated channel list, recomputed when the channels, the profile file or the
     * request origin change. Null when the install has no profile.
     */
    curated(): CuratedState | null {
        if (!this.isCurated) return null;
        const profile = this.curationProfile();
        if (!profile) return null;
        const hit = this._curated;
        if (hit && hit.channels === this.channels && hit.profile === profile && hit.base === this.publicBaseUrl) return hit;
        const name = this.curationName;
        const base = this.publicBaseUrl;
        const list = applyCuration(
            this.channels,
            orderGroups(this.channels, this.groupOrder, this.providerName === 'iptv-org'),
            profile,
            {
                idPrefix: this.idPrefix,
                logoUrl: logo => /^https?:\/\//i.test(logo) ? logo : base && name ? `${base}/curation/${name}/logos/${encodeURIComponent(logo)}${logoVersion(name, logo)}` : undefined,
            },
        );
        this._curated = { channels: this.channels, profile, base, list, map: new Map(list.channels.map(c => [c.id, c])) };
        return this._curated;
    }

    /** A profile file (CURATION_DIR) or the profile of a Customize configuration. */
    get isCurated(): boolean {
        return !!this.curationName || !!this.config.multi;
    }

    private curationProfile(): Profile | null {
        if (this.config.multi) return this.config.multi.profile();
        return this.curationName ? loadProfile(this.curationName) : null;
    }

    /** Rebuilds the manifest genres after the profile changed. No-op without a profile. */
    async refreshCuratedGenres() {
        if (!this.isCurated) return;
        const profile = this.curationProfile();
        if (!profile || profile === this._genresProfile) return;
        await this.ensureDataLoaded();
        if (this.channels.length) this.buildGenresInManifest();
    }

    private findChannel(id: string) {
        const curated = this.curated();
        return curated ? curated.map.get(id) : this.channelMap.get(id);
    }

    get posterShape(): PosterShape {
        return toPosterShape(this.config.posterShape);
    }

    /** The channel's own logo for the TV guide grid, which shows `logo` before `poster`. */
    channelLogo(item: any): string | undefined {
        const raw = item.attributes?.['tvg-logo'] || item.logo;
        return typeof raw === 'string' && /^https?:\/\//i.test(raw.trim()) ? raw.trim() : undefined;
    }

    deriveFallbackLogoUrl(item: any) {
        const [w, h] = POSTER_SIZES[this.posterShape];
        let finalUrl: string;
        const logoAttr = item.attributes?.['tvg-logo'] || item.logo;
        if (logoAttr && logoAttr.trim()) {
            finalUrl = logoAttr;
        } else {
            finalUrl = `https://placehold.co/${w}x${h}/2b2b2b/FFFFFF.png?text=${encodeURIComponent(item.name || 'TV')}`;
        }

        // Channels of a Customize configuration carry their own list's setting
        if ((item.reformatLogos ?? this.config.reformatLogos) && !item.curatedLogo && finalUrl.startsWith('http') && !finalUrl.includes('wsrv.nl') && !finalUrl.includes('placehold.co')) {
            if (finalUrl.includes('imgur.com')) {
                finalUrl = `https://proxy.duckduckgo.com/iu/?u=${encodeURIComponent(finalUrl)}`;
            }
            return `https://wsrv.nl/?url=${encodeURIComponent(finalUrl)}&w=${w}&h=${h}&fit=contain&we&bg=2b2b2b`;
        }
        return finalUrl;
    }

    generateMetaPreview(item: any) {
        const logoUrl = this.deriveFallbackLogoUrl(item);
        const logo = this.channelLogo(item);
        return {
            id: item.id,
            type: 'tv',
            name: item.name,
            description: '📡 Live Channel',
            poster: logoUrl,
            // Stremio stretches the background to cover the player; a curated logo there is blown up and cropped
            ...(item.curatedLogo ? {} : { background: logoUrl }),
            ...(logo ? { logo } : {}),
            posterShape: this.posterShape,
            genres: item.category
                ? [item.category]
                : (item.attributes?.['group-title'] ? [item.attributes['group-title']] : ['Live TV']),
            runtime: 'Live',
            behaviorHints: { isLive: true },
        };
    }

    getProgrammeVideos(item: any, from = -Infinity, to = Infinity) {
        const epgId = item.attributes?.['tvg-id'] || item.attributes?.['tvg-name'];
        const programmes = this.programmesOf(item);
        if (!programmes) return [];
        const offsetMs = (this.config.epgOffsetHours as number) * 3600000;
        const videos: any[] = [];
        for (const p of programmes) {
            const start = p.start + offsetMs;
            const stop = p.stop + offsetMs;
            if (stop <= start || stop <= from || start >= to) continue;
            const startTime = new Date(start).toISOString();
            videos.push({
                id: `${item.id}:epg:${startTime}`,
                title: p.title,
                overview: p.desc || undefined,
                released: startTime,
                startTime,
                endTime: new Date(stop).toISOString(),
                runtime: `${Math.round((stop - start) / 60000)} min`,
                ...(p.icon ? { thumbnail: p.icon } : {}),
            });
        }
        return videos;
    }

    /** Full meta for one channel on the native guide grid for a UTC day (YYYY-MM-DD). */
    generateGuideMeta(item: any, date: string) {
        const dayStart = Date.parse(`${date}T00:00:00.000Z`);
        const dayEnd = dayStart + 24 * 3600000;
        return {
            ...this.generateMetaPreview(item),
            behaviorHints: { isLive: true, hasScheduledVideos: true },
            videos: this.getProgrammeVideos(item, dayStart, dayEnd),
        };
    }

    async getStreams(id: string) {
        await this.ensureDataLoaded();
        const item = this.findChannel(id);
        if (!item) return [];

        const hintsFor = (src: { userAgent?: string; referrer?: string }) => {
            const reqHeaders: Record<string, string> = {};
            if (src.userAgent) reqHeaders['User-Agent'] = src.userAgent;
            if (src.referrer)  reqHeaders['Referer']    = src.referrer;
            return Object.keys(reqHeaders).length
                ? { notWebReady: true, proxyHeaders: { request: reqHeaders } }
                : { notWebReady: true };
        };
        const behaviorHints = hintsFor(item);

        // A curated channel made of several provider channels: one stream per source, in the profile's order
        if (Array.isArray(item.variants) && item.variants.length) {
            return item.variants.map((v: { url: string; label: string; userAgent?: string; referrer?: string }) => ({
                url: v.url,
                name: item.name,
                description: v.label,
                behaviorHints: hintsFor(v),
            }));
        }

        // No `title`: stremio-core drops a stream that has both `title` and `description`
        const stream = (url: string, label: string) => ({
            url,
            name: item.name,
            description: label,
            behaviorHints,
        });

        if (item.urls && item.urls.length > 0) {
            return item.urls.map((url: string, index: number) =>
                stream(url, item.urls.length > 1 ? `Link ${index + 1}` : 'Live'));
        }

        const streams = [stream(item.url, 'Live')];

        const xtreamRe = /^https?:\/\/[^/]+\/[^/]+\/[^/]+\/(\d+)$/;
        if (xtreamRe.test(item.url)) {
            streams.unshift(stream(item.url + '.m3u8', 'HLS'));
        }

        return streams;
    }

    async getDetailedMeta(id: string) {
        await this.ensureDataLoaded();
        await this.ensureEpgLoaded();
        const item = this.findChannel(id);
        if (!item) return null;
        const epgId = item.attributes?.['tvg-id'] || item.attributes?.['tvg-name'];
        const programmes = this.programmesOf(item);
        const guide = epgId && programmes ? { [epgId]: programmes } : this.epgData;
        const current = getCurrentProgram(guide, epgId, this.config.epgOffsetHours as number);
        const upcoming = getUpcomingPrograms(guide, epgId, 3, this.config.epgOffsetHours as number);
        let description = `📺 CHANNEL: ${item.name}`;
        // With the native guide the client shows the schedule in the viewer's time zone;
        // the text below would repeat it in the server's.
        if (current && !this.nativeEpg) {
            const start = current.startTime?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) || '';
            const end = current.stopTime?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) || '';
            description += `\n\n📡 NOW: ${current.title}${start && end ? ` (${start}-${end})` : ''}`;
            if (current.description) description += `\n\n${current.description}`;
        }
        if (upcoming.length && !this.nativeEpg) {
            description += '\n\n📅 UPCOMING:\n';
            for (const p of upcoming) {
                description += `${p.startTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${p.title}\n`;
            }
        }
        const logoUrl = this.deriveFallbackLogoUrl(item);
        const logo = this.channelLogo(item);
        // With the native guide, the artwork of the programme on air fills the channel page
        const nowArt = this.nativeEpg ? current?.icon : undefined;
        return {
            id: item.id,
            type: 'tv',
            name: item.name,
            poster: logoUrl,
            // Stremio stretches the background to cover the player; a curated logo there is blown up and cropped
            ...(nowArt ? { background: nowArt } : item.curatedLogo ? {} : { background: logoUrl }),
            ...(logo ? { logo } : {}),
            posterShape: this.posterShape,
            description,
            genres: item.category
                ? [item.category]
                : (item.attributes?.['group-title'] ? [item.attributes['group-title']] : ['Live TV']),
            runtime: 'Live',
            ...(this.nativeEpg ? {
                behaviorHints: { isLive: true, hasScheduledVideos: true },
                videos: this.getProgrammeVideos(item, Date.now() - 3 * 3600000),
            } : {}),
        };
    }

    _resetEvictTimer() {
        clearTimeout(this._evictTimer);
        this._evictTimer = setTimeout(() => this._evictFromMemory(), env.DATA_MEMORY_TTL_MS);
    }

    private _startUpdateTimer() {
        if (this._updateTimer !== null) return; // already running: guard against double-start
        this._updateTimer = setInterval(() => {
            // Skip if circuit is open
            if (this._timerPausedUntil !== null && Date.now() < this._timerPausedUntil) return;

            this.updateData().then(() => {
                this._timerConsecutiveFailures = 0;
                this._timerPausedUntil = null;
            }).catch((e: any) => {
                this._timerConsecutiveFailures++;
                if (this._timerConsecutiveFailures >= 3) {
                    this._timerPausedUntil = Date.now() + 30 * 60_000; // pause 30 min
                    this.log.warn(`[TIMER] Circuit open after ${this._timerConsecutiveFailures} failures, pausing 30 min`);
                }
                this.log.error('[TIMER] Background update failed:', e.message);
            });
        }, env.UPDATE_INTERVAL_MS);
        // unref: don't prevent Node.js process exit if this is the only active handle
        if (typeof (this._updateTimer as any).unref === 'function') {
            (this._updateTimer as any).unref();
        }
    }

    _evictFromMemory() {
        clearTimeout(this._evictTimer);
        clearInterval(this._updateTimer);   // kill update timer
        this._updateTimer = null;           // allow GC and re-start check
        this._evictTimer = null;
        this.channels = [];
        this.channelMap = new Map();
        this.epgData = {};
        this._curated = null;
        this._genresProfile = null;
        this.log.debug('Data evicted from RAM', { cacheKey: this.cacheKey });
    }

    async ensureDataLoaded() {
        if (env.WORKER) return; // No eviction or background timers between requests
        if (this.channels.length > 0) {
            this._resetEvictTimer();
            return;
        }
        if (!CACHE_ENABLED) return;
        if (this._loadPromise) {
            await this._loadPromise;
            return;
        }
        this._loadPromise = this.loadChannelsFromCache().finally(() => { this._loadPromise = null; });
        await this._loadPromise;
        this._resetEvictTimer();
        this._startUpdateTimer();    // start/resume background updates
    }

    async getChannelsForCatalog() {
        await this.ensureDataLoaded();
        if (!this.isCurated) return this.channels;
        await this.refreshCuratedGenres();
        return this.curated()?.list.channels ?? this.channels;
    }
}

export { CACHE_ENABLED };
