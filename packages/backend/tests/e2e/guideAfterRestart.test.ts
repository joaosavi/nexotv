/**
 * A server restart with a warm cache: the first catalog request deletes the cached
 * list and guide and downloads the list again, so it must download the guide too.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import http from 'http';

const DIR = vi.hoisted(() => {
    const nodeFs = require('fs');
    const nodeOs = require('os');
    const nodePath = require('path');
    const dir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'nexotv-restart-'));
    process.env.ALLOW_LOCAL_URLS = 'true';
    process.env.CACHE_ENABLED = 'false';
    return dir as string;
});

import { M3UEPGAddon } from '../../src/addon/M3UEPGAddon';

let base = '';
let server: http.Server;
let guideHits = 0;

function xmltvNow(id: string, title: string) {
    const t = (ms: number) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
    const now = Date.now();
    return `<?xml version="1.0"?><tv><channel id="${id}"><display-name>${id}</display-name></channel>` +
        `<programme start="${t(now - 1800000)}" stop="${t(now + 1800000)}" channel="${id}"><title>${title}</title></programme></tv>`;
}

beforeAll(async () => {
    server = http.createServer((req, res) => {
        if (req.url?.startsWith('/list.m3u')) {
            res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl' });
            return res.end(['#EXTM3U', '#EXTINF:-1 tvg-id="news.br" group-title="News",News HD', `${base}/live/news.m3u8`].join('\n'));
        }
        if (req.url?.startsWith('/guide.xml')) {
            guideHits++;
            res.writeHead(200, { 'Content-Type': 'application/xml' });
            return res.end(xmltvNow('news.br', 'Evening news'));
        }
        res.writeHead(404);
        res.end();
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('fixture server has no port');
    base = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(DIR, { recursive: true, force: true });
});

describe('guide after a restart', () => {
    it('downloads the guide again when the first catalog request refreshes a cached list', async () => {
        const config = { provider: 'm3u', m3uUrl: `${base}/list.m3u`, enableEpg: true, epgUrl: `${base}/guide.xml` };

        // Before the restart: one full fetch, which stamps lastEpgUpdate
        const before = new M3UEPGAddon(config);
        await before.updateData(true);
        expect(before.epgData['news.br']).toHaveLength(1);

        // After the restart: loadChannelsFromCache restores the channels and lastEpgUpdate,
        // not the guide, and the list is older than the bootstrap's "just fetched" window
        const after = new M3UEPGAddon(config);
        after.channels = before.channels;
        after.lastEpgUpdate = before.lastEpgUpdate;
        after.lastUpdate = Date.now() - 10 * 60 * 1000;
        const hits = guideHits;
        await after.refreshOnFirstCatalogRequest();
        expect(guideHits).toBe(hits + 1);
        expect(after.epgData['news.br']).toHaveLength(1);
        before._evictFromMemory();
        after._evictFromMemory();
    });
});
