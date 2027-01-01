import { AsyncLocalStorage } from 'node:async_hooks';
import { createStorageKey } from '../src/addon/M3UEPGAddon';
import { tryParseConfigToken } from '../src/utils/cryptoConfig';
import env from '../src/config/env';

// Only store serialized provider data in a named cache, never in the public
// HTTP cache. Keys are provider storage hashes, not install URLs.
const url = (key: string) => 'https://nexotv.invalid/' + encodeURIComponent(key);
const open = () => caches.open('nexotv-providers-v1');

// Reuse the already-read snapshot only within the request that checked it.
const snapshot = new AsyncLocalStorage<{ key: string; data: unknown }>();

export async function serveSmallInstall(token: string, serve: () => Promise<Response>) {
    if (!env.CACHE_ENABLED) return null;
    try {
        const config = tryParseConfigToken(decodeURIComponent(token));
        if (config.curation || config.multi || config.enableEpg) return null;
        const key = 'addon:channels:' + createStorageKey(config);
        const hit = await (await open()).match(url(key));
        if (!hit) return null;
        // Leave large lists, guide parsing and refreshes to a per-install object.
        if (Number(hit.headers.get('X-Bytes') ?? Infinity) > 128 * 1024) {
            await hit.body?.cancel();
            return null;
        }
        const data = await hit.json<{ lastUpdate: number }>();
        if (!data.lastUpdate || Date.now() - data.lastUpdate >= env.UPDATE_INTERVAL_MS) return null;
        return snapshot.run({ key, data }, serve);
    } catch {
        // A miss, unavailable cache or malformed token follows the regular handler.
        return null;
    }
}

export const providerCache = {
    async get(key: string) {
        const current = snapshot.getStore();
        if (current?.key === key) return current.data;
        try {
            const hit = await (await open()).match(url(key));
            return hit ? await hit.json() : null;
        } catch {
            return null;
        }
    },
    async set(key: string, data: unknown, ttlMs: number) {
        try {
            const json = JSON.stringify(data);
            const response = new Response(json, {
                headers: {
                    'X-Bytes': String(Buffer.byteLength(json)),
                    'Cache-Control': 'max-age=' + Math.ceil(ttlMs / 1000),
                },
            });
            await (await open()).put(url(key), response);
        } catch {
            console.warn('Provider cache unavailable, serving fresh data');
        }
    },
    async del(key: string) {
        await (await open()).delete(url(key));
    },
};
