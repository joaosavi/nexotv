import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, it, vi } from 'vitest';
import { fetchXtreamOverSocket } from '../../src/providers/xtreamSocket';

vi.mock('../../src/config/env', () => ({ default: { ALLOW_LOCAL_URLS: true, EPG_MAX_BYTES: 8192 } }));

it('accepts a bodyless 304 that advertises the cached representation size', async () => {
    let validator: string | undefined;
    const server = createServer((request, response) => {
        validator = request.headers['if-none-match'];
        response.writeHead(304, { 'Content-Length': '123', ETag: '"test"' });
        response.end();
    }).listen(0, '127.0.0.1');
    try {
        await once(server, 'listening');
        const address = server.address();
        if (!address || typeof address === 'string') throw new Error('Fixture has no TCP address');
        const url = new URL(`http://127.0.0.1:${address.port}/player_api.php`);
        const headers = new Headers({ 'If-None-Match': '"test"' });
        const response = await fetchXtreamOverSocket(url, headers, AbortSignal.timeout(1000));
        expect(validator).toBe('"test"');
        expect(response.status).toBe(304);
        expect(response.headers.get('etag')).toBe('"test"');
        expect(response.body).toBeNull();
    } finally {
        server.close();
        await once(server, 'close');
    }
});

it('returns a guide before the body is complete and closes its socket on cancellation', async () => {
    let clientClosed: Promise<unknown>;
    const server = createServer((_request, response) => {
        clientClosed = once(response, 'close');
        response.writeHead(200, { 'Content-Type': 'application/xml' });
        response.write('<tv>');
    }).listen(0, '127.0.0.1');
    try {
        await once(server, 'listening');
        const address = server.address();
        if (!address || typeof address === 'string') throw new Error('Fixture has no TCP address');
        const url = new URL(`http://127.0.0.1:${address.port}/xmltv.php`);
        const response = await fetchXtreamOverSocket(url, new Headers(), AbortSignal.timeout(5000));
        const reader = response.body!.getReader();
        const { value } = await reader.read();
        expect(new TextDecoder().decode(value)).toBe('<tv>');
        await reader.cancel();
        await expect(Promise.race([clientClosed!.then(() => 'closed'), delay(500, 'still open')]))
            .resolves.toBe('closed');
    } finally {
        server.closeAllConnections();
        server.close();
        await once(server, 'close');
    }
});
