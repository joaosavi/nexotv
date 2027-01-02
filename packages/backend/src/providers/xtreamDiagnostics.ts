import { makeLogger } from '../utils/logger';

const log = makeLogger('XTREAM');
const BODY_LIMIT = 4096;
const BODY_TIMEOUT_MS = 500;

function originOf(value: string) {
    try {
        return new URL(value).origin;
    } catch {
        return undefined;
    }
}

/** Sample only a rejected response and return only a recognized error code. */
async function responseBodyErrorCode(response: Response) {
    if (response.status !== 403 || !response.body) return undefined;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<null>(resolve => {
        timer = setTimeout(() => resolve(null), BODY_TIMEOUT_MS);
    });
    try {
        let remaining = BODY_LIMIT;
        let text = '';
        while (remaining > 0) {
            const chunk = await Promise.race([reader.read(), deadline]);
            if (!chunk || chunk.done) break;
            text += decoder.decode(chunk.value.subarray(0, remaining), { stream: true });
            remaining -= chunk.value.byteLength;
        }
        return /\berror\s*(?:code\s*)?[:#]?\s*(1003|1020|1021|1050)\b/i.exec(text.replace(/<[^>]*>/g, ' '))?.[1];
    } catch {
        return undefined;
    } finally {
        clearTimeout(timer);
        void reader.cancel().catch(() => {});
    }
}

export async function logXtreamResponse(action: string, url: string, response: Response, durationMs: number) {
    const ray = response.headers.get('cf-ray') ?? '';
    const contentType = response.headers.get('content-type') ?? '';
    log.info('API response', {
        action,
        origin: originOf(url),
        finalOrigin: originOf(response.url),
        redirected: response.redirected,
        status: response.status,
        durationMs,
        userAgent: 'runtime default',
        contentType: /json/i.test(contentType) ? 'json' : /html/i.test(contentType) ? 'html' : 'other',
        cloudflareServer: response.headers.get('server')?.toLowerCase() === 'cloudflare',
        cloudflareRay: /^[a-f0-9]{16}(?:-[A-Z]{3})?$/.test(ray) ? ray : undefined,
        cloudflareChallenge: response.headers.get('cf-mitigated') === 'challenge',
        responseBodyErrorCode: await responseBodyErrorCode(response),
    });
}

export function logXtreamTransportFailure(action: string, url: string, durationMs: number, localDeadlineExceeded: boolean) {
    log.info('API request failed', { action, origin: originOf(url), durationMs, localDeadlineExceeded });
}
