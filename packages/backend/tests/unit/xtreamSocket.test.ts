import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect, it, vi } from 'vitest';
import { fetchXtreamOverSocket } from '../../src/providers/xtreamSocket';

vi.mock('../../src/config/env', () => ({ default: { ALLOW_LOCAL_URLS: true } }));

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
