// Only store serialized provider data in a named cache, never in the public
// HTTP cache. Keys are provider storage hashes, not install URLs.
const url = (key: string) => 'https://nexotv.invalid/' + encodeURIComponent(key);
const open = () => caches.open('nexotv-providers-v1');

export const providerCache = {
    async get(key: string) {
        try {
            const hit = await (await open()).match(url(key));
            return hit ? await hit.json() : null;
        } catch {
            return null;
        }
    },
    async set(key: string, data: unknown, ttlMs: number) {
        try {
            const response = Response.json(data, {
                headers: { 'Cache-Control': 'max-age=' + Math.ceil(ttlMs / 1000) },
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
