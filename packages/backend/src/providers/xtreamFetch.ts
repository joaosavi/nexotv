import env from '../config/env';
import { fetchXtreamOverSocket } from './xtreamSocket';

interface PanelRequest {
    signal: AbortSignal;
    headers?: HeadersInit;
}

/** Fetch a validated panel endpoint. The built-in guide consumes its response as a stream. */
export async function fetchXtreamPanel(url: string, { signal, headers }: PanelRequest): Promise<Response> {
    const requestHeaders = new Headers(headers);
    // Workers omit the default User-Agent sent by Node's fetch.
    if (env.WORKER) requestHeaders.set('User-Agent', 'node');

    const first = await fetch(url, { headers: requestHeaders, signal });
    const canRetry = env.WORKER && url.startsWith('http://') && first.status === 403 && !first.redirected
        && first.headers.get('server')?.toLowerCase() === 'cloudflare'
        && first.headers.get('content-type')?.toLowerCase().includes('text/html')
        && !first.headers.has('cf-mitigated');
    if (!canRetry) return first;

    try {
        const target = new URL(url);
        const retry = await fetchXtreamOverSocket(target, requestHeaders, signal);
        // Read the catalog within its original timeout before replacing the failed response.
        const response = target.pathname.endsWith('/player_api.php') && retry.body
            ? new Response(await retry.arrayBuffer(), { status: retry.status, headers: retry.headers })
            : retry;
        void first.body?.cancel().catch(() => {});
        return response;
    } catch {
        return first;
    }
}
