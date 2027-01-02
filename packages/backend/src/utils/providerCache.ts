import * as sqliteCache from './sqliteCache';

interface ProviderCache {
    get(key: string): any;
    set(key: string, value: unknown, ttlMs: number): Promise<void> | void;
    del(key: string): Promise<void> | void;
}

export let channelsCache: ProviderCache = { get: sqliteCache.getRaw, set: sqliteCache.setRaw, del: sqliteCache.del };
export let guideCache: ProviderCache = sqliteCache;

export function useProviderCache(cache: ProviderCache) {
    channelsCache = guideCache = cache;
}
