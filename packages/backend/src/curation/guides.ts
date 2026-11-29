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
    pending: Promise<void> | null;
    error: string | null;
}

/** After a failed download, wait this long before trying the URL again. */
const RETRY_AFTER_MS = 5 * 60 * 1000;

/**
 * Extra XMLTV guides a curation profile lists in `guides`. One copy per URL and
 * guide mode, shared by every install of the profile, so ten installs cost one
 * download. Refreshed after EPG_UPDATE_INTERVAL_MS; a failed refresh keeps the
 * last good copy. Only reached through a profile, so never without CURATION_DIR.
 */
const entries = new Map<string, Entry>();

const keyOf = (url: string, nativeDays?: number) => `${nativeDays ?? 0} ${url}`;

async function download(url: string, nativeDays?: number): Promise<Programmes> {
    await validatePublicUrl(url);
    const resp = await fetch(url, { signal: AbortSignal.timeout(env.EPG_FETCH_TIMEOUT_MS) });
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

function refresh(url: string, nativeDays?: number): Promise<void> {
    const key = keyOf(url, nativeDays);
    let entry = entries.get(key);
    if (!entry) {
        entry = { data: {}, fetchedAt: 0, pending: null, error: null };
        entries.set(key, entry);
    }
    const age = Date.now() - entry.fetchedAt;
    const wait = entry.error ? RETRY_AFTER_MS : env.EPG_UPDATE_INTERVAL_MS;
    if (age < wait) return Promise.resolve();
    if (!entry.pending) {
        const e = entry;
        e.pending = download(url, nativeDays)
            .then(data => { e.data = data; e.error = null; })
            .catch(err => {
                e.error = err instanceof Error ? err.message : String(err);
                log.warn('[CURATION] Extra guide failed', { url, error: e.error });
            })
            .finally(() => { e.fetchedAt = Date.now(); e.pending = null; });
    }
    // A guide already in memory answers now and refreshes in the background
    return Object.keys(entry.data).length > 0 ? Promise.resolve() : entry.pending;
}

/** Makes sure each guide is in memory, downloading the ones never loaded. Never throws. */
export async function loadExtraGuides(urls: string[], nativeDays?: number): Promise<void> {
    await Promise.all(urls.map(u => refresh(u, nativeDays)));
}

/** Programmes for one guide channel id from the first extra guide that has it. */
export function extraProgrammes(urls: string[], nativeDays: number | undefined, id: string): any[] | undefined {
    for (const url of urls) {
        const list = entries.get(keyOf(url, nativeDays))?.data[id];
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
        const entry = entries.get(keyOf(url, nativeDays));
        let host = url;
        try { host = new URL(url).host; } catch { /* keep the text */ }
        return {
            host,
            channels: entry ? Object.keys(entry.data).length : 0,
            ...(entry?.error ? { error: entry.error } : {}),
        };
    });
}

/** Test hook: forget every downloaded guide. */
export function clearExtraGuides() {
    entries.clear();
}
