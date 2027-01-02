import { connect, isIP } from 'node:net';
import { pipeline, Readable, Transform } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { HTTPParser } from 'http-parser-js';
import env from '../config/env';

const CATALOG_MAX_BYTES = 24 * 1024 * 1024;
const decoders = new Map([
    ['gzip', createGunzip],
    ['deflate', createInflate],
    ['br', createBrotliDecompress],
]);

/**
 * Read one HTTP response from a validated panel. The Workers TCP runtime
 * checks the destination on connect. Redirects stay on the normal fetch path.
 */
export async function fetchXtreamOverSocket(url: URL, headers: Headers, signal: AbortSignal): Promise<Response> {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const isGuide = url.pathname.endsWith('/xmltv.php');
    if (url.protocol !== 'http:' || url.username || url.password
        || (!isGuide && !url.pathname.endsWith('/player_api.php'))
        || (!env.ALLOW_LOCAL_URLS && isIP(host))) {
        throw new Error('Unsupported Xtream socket destination');
    }
    signal.throwIfAborted();

    const maxBytes = isGuide ? env.EPG_MAX_BYTES : CATALOG_MAX_BYTES;
    const responseHeaders = new Headers();
    const parser = new HTTPParser(HTTPParser.RESPONSE);
    parser.maxHeaderSize = 16 * 1024;
    let status: number | undefined;
    let complete = false;
    let wireBytes = 0;
    let bodyBytes = 0;
    const pending: Buffer[] = [];

    parser[HTTPParser.kOnHeadersComplete] = info => {
        if (status !== undefined || info.upgrade || info.statusCode < 200 || info.statusCode > 599) {
            throw new Error('Unsupported Xtream HTTP response');
        }
        status = info.statusCode;
        for (let i = 0; i < info.headers.length; i += 2) {
            const name = info.headers[i].toLowerCase();
            if (['content-type', 'content-encoding', 'etag'].includes(name)) {
                responseHeaders.append(name, info.headers[i + 1]);
            }
        }
        if ([204, 205, 304].includes(status)) return 1;
    };
    parser[HTTPParser.kOnBody] = (chunk, offset, length) => {
        bodyBytes += length;
        if (bodyBytes > maxBytes) throw new Error('Xtream socket response exceeds the download limit');
        pending.push(chunk.subarray(offset, offset + length));
    };
    parser[HTTPParser.kOnMessageComplete] = () => { complete = true; };

    const socket = connect({ host, port: Number(url.port || 80) });
    const abort = () => socket.destroy(new Error('Xtream socket request timed out'));
    signal.addEventListener('abort', abort, { once: true });
    const packets = socket[Symbol.asyncIterator]();
    const close = () => {
        signal.removeEventListener('abort', abort);
        socket.destroy();
    };

    async function readPacket() {
        const packet = await packets.next();
        if (packet.done) {
            if (parser.finish() instanceof Error || !complete) throw new Error('Incomplete Xtream HTTP response');
            return;
        }
        wireBytes += packet.value.length;
        // Bound framing overhead too, including chunk extensions and trailers.
        if (wireBytes > maxBytes + 512 * 1024) throw new Error('Xtream socket response exceeds the wire limit');
        if (parser.execute(packet.value) instanceof Error) throw new Error('Invalid Xtream HTTP response');
    }

    async function* readBody() {
        try {
            while (true) {
                yield* pending.splice(0);
                if (complete) return;
                await readPacket();
            }
        } finally {
            close();
        }
    }

    try {
        const etag = headers.get('if-none-match');
        socket.write([
            `GET ${url.pathname}${url.search} HTTP/1.1`,
            `Host: ${url.host}`,
            'User-Agent: node',
            isGuide ? 'Accept: application/xml, text/xml, */*' : 'Accept: application/json',
            'Accept-Encoding: gzip, deflate, br',
            'Connection: close',
            ...(etag ? [`If-None-Match: ${etag}`] : []),
            '', '',
        ].join('\r\n'));
        while (status === undefined) await readPacket();
        if (complete && pending.length === 0) {
            close();
            return new Response(null, { status, headers: responseHeaders });
        }

        const encoding = responseHeaders.get('content-encoding')?.toLowerCase();
        const decoder = encoding && encoding !== 'identity' ? decoders.get(encoding) : undefined;
        if (encoding && encoding !== 'identity' && !decoder) {
            throw new Error('Unsupported encoding in Xtream socket response');
        }

        const source = Readable.from(readBody(), { objectMode: false });
        if (decoder) responseHeaders.delete('content-encoding');
        let decodedBytes = 0;
        const output = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
                decodedBytes += chunk.length;
                if (decodedBytes > maxBytes) {
                    callback(new Error('Xtream response exceeds the decoded size limit'));
                    return;
                }
                callback(null, chunk);
            },
        });
        // Cancellation must interrupt any pending socket read before the source generator can return.
        output.once('close', close);
        pipeline([source, ...(decoder ? [decoder()] : []), output], () => {});
        const body = Readable.toWeb(output, {
            strategy: { highWaterMark: output.readableHighWaterMark, size: (chunk: Uint8Array) => chunk.byteLength },
        }) as unknown as ReadableStream<Uint8Array>;
        return new Response(body, { status, headers: responseHeaders });
    } catch (error) {
        close();
        throw error;
    }
}
