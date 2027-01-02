import { connect, isIP } from 'node:net';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';
import { HTTPParser } from 'http-parser-js';
import env from '../config/env';

const MAX_RESPONSE_BYTES = 24 * 1024 * 1024;
const decoders = new Map([
    ['gzip', gunzipSync],
    ['deflate', inflateSync],
    ['br', brotliDecompressSync],
]);

export type XtreamSocketFailure = {
    reason: 'destination' | 'timeout' | 'network' | 'http-framing' | 'incomplete-body' | 'response-limit' | 'content-encoding' | 'decode';
    status?: number;
    bodyBytes?: number;
};

export class XtreamSocketError extends Error {
    constructor(readonly details: XtreamSocketFailure) {
        super(`Xtream socket: ${details.reason}`);
    }
}

/**
 * A single plain HTTP request to an Xtream panel that passed URL validation.
 * The Workers TCP runtime enforces public address restrictions on connect.
 * Keep it to the configured endpoint and leave redirects to normal fetch.
 */
export async function fetchXtreamOverSocket(url: URL, headers: Headers, signal: AbortSignal): Promise<Response> {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (url.protocol !== 'http:' || url.username || url.password || !url.pathname.endsWith('/player_api.php')
        || (!env.ALLOW_LOCAL_URLS && isIP(host))) {
        throw new XtreamSocketError({ reason: 'destination' });
    }
    const parser = new HTTPParser(HTTPParser.RESPONSE);
    parser.maxHeaderSize = 16 * 1024;
    let status: number;
    let responseHeaders: Headers;
    let complete = false;
    let size = 0;
    let wireBytes = 0;
    const chunks: Buffer[] = [];
    const fail = (reason: XtreamSocketFailure['reason']) => new XtreamSocketError({ reason, status, bodyBytes: size });

    parser[HTTPParser.kOnHeadersComplete] = info => {
        if (status !== undefined || info.upgrade || info.statusCode < 200 || info.statusCode > 599) {
            throw fail('http-framing');
        }
        status = info.statusCode;
        responseHeaders = new Headers();
        for (let i = 0; i < info.headers.length; i += 2) {
            const name = info.headers[i].toLowerCase();
            if (['content-type', 'content-encoding', 'etag'].includes(name)) {
                responseHeaders.append(name, info.headers[i + 1]);
            }
        }
        if ([204, 205, 304].includes(status)) return 1;
    };
    parser[HTTPParser.kOnBody] = (chunk, offset, length) => {
        size += length;
        if (size > MAX_RESPONSE_BYTES) throw fail('response-limit');
        chunks.push(chunk.subarray(offset, offset + length));
    };
    parser[HTTPParser.kOnMessageComplete] = () => { complete = true; };

    if (signal.aborted) throw fail('timeout');
    const socket = connect({ host, port: Number(url.port || 80) });
    const abort = () => socket.destroy(fail('timeout'));
    signal.addEventListener('abort', abort, { once: true });
    try {
        const etag = headers.get('if-none-match');
        socket.write([
            `GET ${url.pathname}${url.search} HTTP/1.1`,
            `Host: ${url.host}`,
            'User-Agent: node',
            'Accept: application/json',
            'Accept-Encoding: gzip, deflate, br',
            'Connection: close',
            ...(etag ? [`If-None-Match: ${etag}`] : []),
            '', '',
        ].join('\r\n'));
        for await (const chunk of socket) {
            wireBytes += chunk.length;
            if (wireBytes > MAX_RESPONSE_BYTES + 512 * 1024) throw fail('response-limit');
            const result = parser.execute(chunk);
            if (result instanceof Error) throw fail('http-framing');
            if (complete) break;
        }
        if (!complete) {
            const result = parser.finish();
            if (result instanceof Error) throw fail('incomplete-body');
        }
        if (!complete || status === undefined) throw fail('incomplete-body');
        let body = size ? Buffer.concat(chunks, size) : null;
        chunks.length = 0;
        const encoding = responseHeaders.get('content-encoding')?.toLowerCase();
        if (body && encoding && encoding !== 'identity') {
            const decode = decoders.get(encoding);
            if (!decode) throw fail('content-encoding');
            try {
                body = decode(body, { maxOutputLength: MAX_RESPONSE_BYTES });
            } catch (error) {
                throw fail(error?.code === 'ERR_BUFFER_TOO_LARGE' ? 'response-limit' : 'decode');
            }
            responseHeaders.delete('content-encoding');
        }
        return new Response(body, { status, headers: responseHeaders });
    } catch (error) {
        if (error instanceof XtreamSocketError) throw error;
        throw fail(signal.aborted ? 'timeout' : status === undefined ? 'network' : 'incomplete-body');
    } finally {
        signal.removeEventListener('abort', abort);
        socket.destroy();
    }
}
