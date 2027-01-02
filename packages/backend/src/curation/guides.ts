import { createHash } from 'node:crypto';
import { guideCache } from '../utils/providerCache';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Readable } from 'stream';
import env from '../config/env';
import { parseEPGStream } from '../parsers/epgParser';
import { validatePublicUrl } from '../utils/validateUrl';
import { makeLogger } from '../utils/logger';

const log = makeLogger();

type Programmes = Record<string, any[]>;

interface Entry {
    data: Programmes;
    fetchedAt: number;
    /** Last time an install asked for this guide; unused guides leave memory. */
    usedAt: number;
    pending: Promise<void> | null;
    error: string | null;
}

/** After a failed download, wait this long before trying the URL again. */
const RETRY_AFTER_MS = 5 * 60 * 1000;
/** Redirects followed, each one checked again as a public address. */
const MAX_REDIRECTS = 3;

/**
 * Extra XMLTV guides a curation profile lists in `guides`. One copy per URL and
 * guide mode, shared by every install of the profile, so ten installs cost one
 * download. Refreshed after EPG_UPDATE_INTERVAL_MS; a failed refresh keeps the
 * last good copy. Only reached through a profile, so never without CURATION_DIR.
 */
const shared = new Map<string, Entry>();
const local = new AsyncLocalStorage<Map<string, Entry>>();
const entries = () => local.getStore() ?? shared;

// Workers cannot share pending downloads between request contexts.
export function withGuideCache<T>(run: () => T): T {
    return local.run(new Map(), run);
}

const keyOf = (url: string, nativeDays?: number) => `${nativeDays ?? 0} ${url}`;

/**
 * GET that follows redirects by hand, so a public URL that answers 302 to a
 * private address is refused instead of fetched.
 */
async function fetchPublic(url: string, signal: AbortSignal): Promise<Response> {
    let target = url;
    for (let hop = 0; ; hop++) {
        await validatePublicUrl(target);
        const resp = await fetch(target, { signal, redirect: 'manual' });
        const location = resp.headers.get('location');
        if (resp.status < 300 || resp.status >= 400 || !location) return resp;
        try { await resp.body?.cancel(); } catch { /* ignore */ }
        if (hop >= MAX_REDIRECTS) throw new Error(`more than ${MAX_REDIRECTS} redirects`);
        target = new URL(location, target).toString();
    }
}

async function download(url: string, nativeDays?: number): Promise<Programmes> {
    const resp = await fetchPublic(url, AbortSignal.timeout(env.EPG_FETCH_TIMEOUT_MS));
    if (!resp.ok) {
        try { await resp.body?.cancel(); } catch { /* ignore */ }
        throw new Error(`HTTP ${resp.status}`);
    }
    const length = parseInt(resp.headers.get('content-length') ?? '0', 10);
    if (length > env.EPG_MAX_BYTES) {
        try { await resp.body?.cancel(); } catch { /* ignore */ }
        throw new Error(`${(length / 1024 / 1024).toFixed(1)} MB, over the ${(env.EPG_MAX_BYTES / 1024 / 1024).toFixed(0)} MB limit`);
    }
    // The parser applies EPG_MAX_BYTES again after gunzip and returns {} for unreadable XML
    const data = await parseEPGStream(resp.body ? Readable.fromWeb(resp.body as any) : [], undefined, { nativeDays });
    if (Object.keys(data).length === 0) throw new Error('no current or upcoming programmes');
    return data;
}

/** Drops the guides no install asked for in two refresh intervals. */
function sweep(now: number) {
    for (const [key, e] of entries()) {
        if (!e.pending && now - e.usedAt > 2 * env.EPG_UPDATE_INTERVAL_MS) entries().delete(key);
    }
}

async function loadGuide(url: string, nativeDays?: number): Promise<Programmes> {
    if (!env.WORKER || !env.CACHE_ENABLED) return download(url, nativeDays);
    const key = 'extra-guide:' + createHash('sha256').update(keyOf(url, nativeDays)).digest('hex');
    const cached = await guideCache.get(key);
    if (cached) return cached;
    const data = await download(url, nativeDays);
    await guideCache.set(key, data, env.EPG_UPDATE_INTERVAL_MS);
    return data;
}

function refresh(url: string, nativeDays?: number): Promise<void> {
    const now = Date.now();
    sweep(now);
    const key = keyOf(url, nativeDays);
    let entry = entries().get(key);
    if (!entry) {
        entry = { data: {}, fetchedAt: 0, usedAt: now, pending: null, error: null };
        entries().set(key, entry);
    }
    entry.usedAt = now;
    const age = now - entry.fetchedAt;
    const wait = entry.error ? RETRY_AFTER_MS : env.EPG_UPDATE_INTERVAL_MS;
    if (age < wait) return Promise.resolve();
    if (!entry.pending) {
        const e = entry;
        e.pending = loadGuide(url, nativeDays)
            .then(data => { e.data = data; e.error = null; })
            .catch(err => {
                e.error = err instanceof Error ? err.message : String(err);
                log.warn('[CURATION] Extra guide failed', { url, error: e.error });
            })
            .finally(() => { e.fetchedAt = Date.now(); e.pending = null; });
    }
    // A guide already in memory answers now and refreshes in the background
    return !env.WORKER && Object.keys(entry.data).length > 0 ? Promise.resolve() : entry.pending;
}

/** Makes sure each guide is in memory, downloading the ones never loaded. Never throws. */
export async function loadExtraGuides(urls: string[], nativeDays?: number): Promise<void> {
    await Promise.all(urls.map(u => refresh(u, nativeDays)));
}

/** Programmes for one guide channel id from the first extra guide that has it. */
export function extraProgrammes(urls: string[], nativeDays: number | undefined, id: string): any[] | undefined {
    for (const url of urls) {
        const list = entries().get(keyOf(url, nativeDays))?.data[id];
        if (Array.isArray(list) && list.length > 0) return list;
    }
    return undefined;
}

export interface ExtraGuideStatus {
    host: string;
    channels: number;
    error?: string;
}

/** What check.json shows for each extra guide: its host, the channels it has, or why it failed. */
export function extraGuideStatus(urls: string[], nativeDays?: number): ExtraGuideStatus[] {
    return urls.map(url => {
        const entry = entries().get(keyOf(url, nativeDays));
        let host = url;
        try { host = new URL(url).host; } catch { /* keep the text */ }
        return {
            host,
            channels: entry ? Object.keys(entry.data).length : 0,
            ...(entry?.error ? { error: entry.error } : {}),
        };
    });
}

/** Every channel of one extra guide, and the error of its last download. Empty until loadExtraGuides ran. */
export function extraGuideData(url: string, nativeDays?: number): { data: Programmes; error: string | null } {
    const entry = entries().get(keyOf(url, nativeDays));
    return { data: entry?.data ?? {}, error: entry?.error ?? null };
}

/** Test hook: forget every downloaded guide. */
export function clearExtraGuides() {
    entries().clear();
}
